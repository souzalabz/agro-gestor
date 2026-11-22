# DevOps e operação — AgroGestor

> Status: vivo · Fase: R0 · Público: fundador, engenharia e agentes de infraestrutura
> Autoridade: complementa `01-arquitetura.md` (ambientes, NFRs) e `04-seguranca-lgpd.md`.
> Nenhum comando destrutivo roda no CI como padrão. Todo script que toca dados aceita `--dry-run`.

## 1. Topologia de ambientes

| Dimensão | Local | CI | Staging | Produção |
|---|---|---|---|---|
| App | `next dev` (Node 22) | build + `next start` | deploy Vercel (preview/produção de staging) | deploy Vercel (produção) |
| Banco | Postgres na VPS/Supabase | PGlite efêmero **e** Postgres real (service container) | Postgres gerenciado (Neon/Supabase) | Postgres gerenciado/VPS + PITR |
| Dados | seed sintético + 1 fazenda demo | fixtures efêmeras, banco descartado | dados sintéticos (nunca copiar produção) | clientes reais |
| Storage | disco local / MinIO opcional | desligado ou mock | bucket R2 separado (`agrogestor-staging`) | bucket R2 (`agrogestor-prod`) |
| Jobs | executados no processo | desligados | pg-boss ativo | pg-boss ativo |
| Segredos | `.env.local` (não versionado) | secrets do GitHub por environment | environment `staging` | environment `production` com aprovação |
| Migração | automática no `db:migrate` | aplicada do zero em cada job | automática antes do deploy | job dedicado antes do deploy |
| Feature flag | todas ligadas | todas ligadas | por organização | por organização |

**Igual entre ambientes:** mesmo repositório, mesmo SQL de migração, mesmas políticas RLS, mesmo runtime Node, versão principal de Postgres suportada (15+), mesmos testes. **Difere:** volume de dados, concorrência, credenciais, retenção de log e se há PITR.

### Paridade de RLS

1. A política é escrita uma única vez em `db/migrations/*.sql`. Não existe "RLS de staging".
2. Teste de paridade em `tests/rls/parity.test.ts` consulta `pg_catalog.pg_policies` e `pg_class.relrowsecurity` e falha se:
   - uma tabela com `org_id` não tem RLS habilitada;
   - o papel `app_client` tem `BYPASSRLS` ou é superuser;
   - o número de políticas por tabela difere entre PGlite e Postgres real.
3. CI roda a matriz de RLS nos **dois motores** (PGlite para velocidade, Postgres 16 para fidelidade). Divergência é bug de schema, não flake.
4. Continua proibido no schema: extensão que o PGlite não carrega, `CREATE INDEX CONCURRENTLY` dentro de transação, tipo/coluna exótica. Exceção exige ADR e teste no Postgres real.
5. Staging recebe a mesma migration que produção, no mesmo commit. Se staging falha, produção não roda.

## 2. Hospedagem: duas alternativas comparadas

| Critério | A. Vercel + Neon (padrão até R4) | B. Fly.io/Render + Postgres gerenciado próprio |
|---|---|---|
| Simplicidade | Alta: preview por PR, rollback por deployment, zero servidor | Média: Dockerfile, healthcheck, proxy, disco/volume |
| Custo inicial (até 50 fazendas) | ~US$ 45–150/mês | ~US$ 30–120/mês + horas de operação |
| Lock-in | Médio (build/output proprietários, edge runtime) | Baixo (container + Postgres padrão) |
| Preview por PR | Nativo, com URL por commit | Manual (app + banco por PR) |
| PITR | Neon: janela de 7–30 dias por plano | Depende do provedor de PG; se autogerenciado, exige WAL-G/pgBackRest |
| Escala vertical | Boa até dezenas de milhares de req/dia | Boa, mas exige tuning próprio |
| Região no Brasil | `gru1` (São Paulo) | `gru` na Fly; Render sem região BR |
| Risco operacional | Baixo | Médio-alto (patch, backup, failover) |

**Decisão:** A é o padrão em R0–R4 (time de 1 pessoa, prioridade é produto). B fica documentada como escape hatch: `Dockerfile` + `next start` precisam continuar funcionando no CI (`docker build` sem push) para que a migração leve < 1 dia. Reavaliar em R5 (preço/billing) se o custo da Vercel passar de ~20% da receita ou se latência no Brasil piorar.

Ponto de atenção de lock-in: não usar `edge runtime` em rota que fala com o banco, não usar KV proprietário, não usar `next/image` com loader exclusivo. Storage já é R2 (portável). Auth é sessão própria (portável).

## 3. Pipeline de CI

Ordem (falha cedo, barato primeiro). Alvo: **PR ≤ 8 min (p50 6 min)**; `main` ≤ 12 min; nightly ≤ 25 min.

| # | Estágio | Comando (contrato de scripts a criar no R0) | Alvo | Bloqueia merge |
|---|---|---|---|---|
| 1 | Install | `npm ci` (cache npm via `setup-node`) | 45 s | sim |
| 2 | Lint | `npm run lint` | 40 s | sim |
| 3 | Typecheck | `npm run typecheck` (`tsc --noEmit`) | 60 s | sim |
| 4 | Secret scan | `gitleaks detect --redact --no-banner` (histórico completo no `main`) | 20 s | sim |
| 5 | Migration check | `npm run db:check` (ver §4) | 90 s | sim |
| 6 | Unit/domínio (PGlite) | `npm test -- --run` | 90 s | sim |
| 7 | RLS real (Postgres 16) | `npm run test:rls` com `DATABASE_URL` do service | 120 s | sim |
| 8 | Build | `npm run build` | 120 s | sim |
| 9 | Bundle budget | `npm run size` (JS inicial ≤ 200 kB gzip; pacote offline ≤ 5 MB) | 20 s | sim |
| 10 | Smoke E2E (PR, opcional) | `npx playwright test tests/e2e/smoke` | 180 s | não (informativo) |

Configuração do serviço no workflow (documentada aqui, criada no R0):

```yaml
services:
  postgres:
    image: postgres:16
    env: { POSTGRES_PASSWORD: ci, POSTGRES_DB: agro_test }
    options: >-
      --health-cmd "pg_isready -U postgres"
      --health-interval 5s --health-timeout 5s --health-retries 10
```

**Matriz de testes**

| Suíte | Motor | O que cobre | Onde |
|---|---|---|---|
| `tests/domain` | PGlite | regras, constraints, cálculo | todo PR |
| `tests/rls` | Postgres 16 | isolamento org/fazenda, papéis, último owner | todo PR |
| `tests/rls` | PGlite | mesma matriz, rápido | todo PR |
| `tests/parity` | ambos | policies/tabelas iguais, RLS obrigatória | todo PR |
| `tests/sync` | PGlite | idempotência, conflito, ordering por `seq` | todo PR |
| `tests/sync-chaos` | PGlite | rede caindo, lote parcial, device duplicado | `main` + nightly |
| `tests/e2e` | Postgres 16 | fluxo login → fazenda → operação | `main` |

Matriz de RLS mínima (por tabela de tenant): `owner`, `manager`, `field`, `readonly`, `sem membership`, `usuário de outra org`. Para cada um: `SELECT`, `INSERT`, `UPDATE`, `DELETE` esperado. A ausência de `app.user_id` deve negar tudo (**fail-closed**).

**Verificação de migration (`db:check`)**

```bash
npx drizzle-kit generate            # não pode gerar diff: git diff --exit-code db/migrations
npm run db:apply -- --url "$EMPTY_DB_URL"   # aplica do zero
npm run db:verify -- --url "$EMPTY_DB_URL"  # introspecção == schema.ts
npm run db:apply -- --url "$N_MINUS_1_DB_URL" # aplica sobre dump N-1 (tests/fixtures/db/n-1.sql)
npm run db:lint                     # bloqueia DROP COLUMN, NOT NULL sem default, ALTER TYPE
```

`db:lint` falha o PR se a migration contiver operação destrutiva sem marcador `-- expand-contract: contract` e aprovação explícita no PR. `db:check` também detecta drift: migration aplicada em staging que não existe em `main`.

**Cache:** npm (`~/.npm`), `.next/cache` (chave = hash do lockfile + `src/`), browsers do Playwright, imagem Docker (BuildKit). Nunca cachear resultado de teste ou banco.

**Varredura de segredos:** `gitleaks` no CI + secret scanning/push protection do GitHub. Um achado bloqueia merge e abre incidente (runbook §10.5). Falso positivo só é aceito com entrada em `.gitleaksignore` revisada.

## 4. Migração expand/contract (4 passos)

Regra de ouro: **migration antes do código, sempre; e o schema novo precisa servir a versão N-1 do app.** Um deploy nunca remove nada que a versão anterior ainda lê. Versão N-1 é suportada por no mínimo 1 release (ou até o drenar de instâncias antigas).

| Passo | Release | Schema | Código | Saída |
|---|---|---|---|---|
| 1. Expand | R n | adiciona coluna nullable/tabela/índice; nada destrutivo | escreve nos dois formatos se necessário; lê o antigo | N e N-1 rodam |
| 2. Backfill | R n | nenhuma mudança | job idempotente, em lotes de 5k, `--dry-run` primeiro, retomável | coluna preenchida |
| 3. Switch | R n+1 | nada | passa a ler o novo; mantém escrita dupla | N-1 ainda funciona |
| 4. Contract | R n+2 | remove coluna antiga/índice morto | já não referencia o antigo | N-1 já não existe em produção |

Exemplo (renomear `weight_kg` → `weight_kg_x100`):

```sql
-- R n, passo 1 (expand) — seguro para N-1
ALTER TABLE weighing ADD COLUMN weight_kg_x100 integer;
CREATE INDEX CONCURRENTLY IF NOT EXISTS weighing_org_created_idx
  ON weighing (org_id, created_at DESC);
```

```sql
-- R n+2, passo 4 (contract) — só após confirmar que N-1 saiu
ALTER TABLE weighing DROP COLUMN weight_kg;
```

Regras de execução em produção:
- `SET lock_timeout = '3s'; SET statement_timeout = '30s';` para DDL em tabela quente; se estourar, reagendar.
- Índice em tabela grande: `CONCURRENTLY`, fora de transação, em job separado.
- Backfill nunca no mesmo deploy da mudança de leitura; tem flag e throttle.
- Migration roda com papel `app_migrator` (DDL), nunca com `app_client`.
- Migration é **forward-only** em produção. `down` existe para desenvolvimento; rollback real é correção para frente (§5).

## 5. Deploy, preview e rollback

**Fluxo de branches:** trunk-based. PR curto → preview → merge em `main` → staging automático → produção por tag `vX.Y.Z` com aprovação manual.

**Preview por PR**
- App: deployment preview da Vercel por commit (URL comentada no PR).
- Banco: branch do Neon por PR (`neonctl branches create --name pr-<n> --parent main --expire-after 7d`), migrations aplicadas, seed sintético.
- Nunca usar dump de produção em preview. Storage usa bucket `-preview` com prefixo do PR.
- Ao fechar o PR, a branch expira (7 dias). Nada é apagado do banco de produção.

**Migração em produção (job separado, antes do app)**

```bash
npm run db:check -- --url "$PROD_URL"     # dry-run: lista migrations pendentes
npm run db:migrate -- --url "$PROD_URL"   # advisory lock, sem DDL destrutivo
npm run db:verify -- --url "$PROD_URL"    # policies e schema conferem
```

Se a migration falha, o deploy do app **não acontece**. O pipeline falha e dispara o runbook 10.2.

**Feature flag por organização**

```sql
-- db: tabela feature_flag(key, org_id nullable, enabled, rollout_pct, updated_by, updated_at)
UPDATE feature_flag SET enabled = false WHERE key = 'sync_v2' AND org_id = '<uuid>';
```

Regras: toda entrega de R2+ entra atrás de flag; flag tem dono e data de remoção; `enabled=false` é kill switch imediato e não exige deploy. Flag global (`org_id IS NULL`) só com aprovação do fundador.

**Checklist de release (produção)**

1. CI verde em `main`, incluindo RLS no Postgres real.
2. `CHANGELOG` e tag `vX.Y.Z` criados; commit de migration identificado.
3. Ensaio em staging com a mesma migration e smoke E2E verde.
4. Backup/PITR confirmado como disponível (janela de restore conhecida).
5. Migration roda; `db:verify` verde.
6. Deploy do app; smoke em produção (login, painel, push/pull de 1 mutação).
7. Monitorar 30 min: 5xx, p95 de sync, fila de sync, jobs falhos.
8. Rollback documentado neste release (comando + commit anterior) no corpo da release.
9. Flags novas começam desligadas ou em 1 organização piloto.

**Procedimento de rollback (passo a passo)**

1. **Pare o sangramento sem deploy:** desligue a flag nova (`UPDATE feature_flag SET enabled=false ...`) ou ative modo manutenção (`MAINTENANCE=1` no ambiente).
2. **Volte o app** para o deployment anterior (schema já é compatível com N-1 por construção):
   ```bash
   npx vercel ls agrogestor --prod          # identifica deployment anterior
   npx vercel rollback <deployment-url> --yes
   ```
   Se o deploy for container (alternativa B): `fly releases` → `fly deploy --image <tag-anterior>`.
3. **Não reverta migration.** Corrija para frente:
   ```bash
   psql "$PROD_URL" -v ON_ERROR_STOP=1 -f db/hotfix/<data>_<descricao>.sql
   ```
4. **Confirme dados:** contagens por `org_id` antes/depois, `db:verify`, e uma leitura real por organização piloto.
5. **Comunique** clientes afetados (se houve erro visível) e registre incidente com linha do tempo.
6. **Pós-incidente:** teste que teria pegado o bug entra no CI antes de reabrir o release.

## 6. Observabilidade

**Logs estruturados (JSON, stdout)** — campos obrigatórios:

```json
{"ts":"2026-11-17T12:00:00.000Z","level":"info","msg":"sync.push","request_id":"...","trace_id":"...","org_id":"...","user_id":"...","route":"/api/v1/sync/push","status":200,"dur_ms":142,"mutations":50,"conflicts":0}
```

- `request_id` gerado na borda e devolvido no header `x-request-id`; `trace_id` no padrão W3C (`traceparent`), propagado para Postgres via `application_name`/comentário de query quando útil.
- **Nunca** logar: senha, token de sessão, e-mail completo, telefone, CPF, conteúdo de nota, URL assinada. `user_id`/`org_id` são pseudônimos aceitáveis; e-mail vai mascarado (`a***@dominio`).
- Retenção: 90 dias, sem PII (alinhado a `04-seguranca-lgpd.md`); 7 dias em busca rápida, o restante em bucket frio.

**Sentry:** erros do servidor e do cliente, `release` = tag `vX.Y.Z`, `environment`, `org_id` como tag (nunca PII no `extra`). `beforeSend` remove cookies/headers sensíveis. Sample: 100% de erros, 10% de transações (20% em incidente). Alertas: erro novo em produção, regressão de release, taxa de erro > 2%.

**PostHog:** eventos de produto (ativação, primeira operação, sync concluído), `group('organization', org_id)`. Sem PII em propriedades; `person_profiles: 'identified_only'`. Usado para funil, não para debug.

**Métricas de sync (as que importam)**

| Métrica | Definição | SLO / alerta |
|---|---|---|
| `sync.push.p95` | p95 de latência do lote de 50 | ≤ 1,5 s; alerta > 3 s por 10 min |
| `sync.push.error_rate` | 5xx / total | < 0,5%; alerta > 1% por 10 min |
| `sync.outbox.oldest_age` | mutação pendente mais antiga por org | alerta > 30 min (aviso) / > 2 h (page) |
| `sync.conflict.rate` | conflitos / mutações | < 2%; alerta > 5% por 1 h |
| `sync.last_sync_age` | tempo desde último pull por device ativo | alerta se > 24 h em device ativo |
| `jobs.failed` | jobs pg-boss falhos | alerta > 0 por 15 min |

**SLOs e alertas**

| SLI | Meta | Janela | Alerta (page) |
|---|---|---|---|
| Disponibilidade (1 − 5xx/total) | 99,5% R1 → 99,9% R5 | 30 dias | error rate > 2% por 5 min com ≥ 20 req |
| Latência de páginas (p75) | ≤ 2,5 s (4G) | 7 dias | p75 > 3 s por 1 h |
| Push de sync | ver tabela acima | 7 dias | conforme acima |
| Job de sync atrasado | < 5 min | 1 h | atraso > 15 min |
| Banco: conexões | < 80% do limite | 5 min | > 85% por 10 min |
| Banco: disco | < 80% | — | > 85% |
| Backup/PITR | restore point < 5 min | contínuo | sem verificação há 24 h |

Roteamento: page → WhatsApp/telefone do fundador; warning → e-mail + canal interno. Todo alerta tem link para o runbook correspondente. Alerta sem ação documentada é removido.

## 7. Backups, RPO e RTO

| Item | Decisão |
|---|---|
| Mecanismo | PITR contínuo do Postgres gerenciado (WAL) + snapshot diário |
| Retenção | PITR 7 dias (mínimo), snapshot diário 30 dias, snapshot mensal 12 meses |
| RPO | ≤ 15 min |
| RTO | ≤ 4 h |
| Escopo | banco (obrigatório), bucket R2 (versionamento + lifecycle), segredos (cofre versionado), código (git) |
| Teste de restore | **trimestral**, em banco separado, com relatório assinado |

**Runbook de restore (trimestral e real)**

1. Abra incidente e congele mudanças de schema.
2. Identifique o alvo: timestamp exato (PITR) ou snapshot (`snapshot list`).
3. Restaure em instância **nova**, nunca sobrescrevendo produção:
   ```bash
   neonctl branches create --name restore-YYYYMMDD-HHMM --parent main \
     --timestamp "2026-11-17T12:00:00Z"
   ```
4. Valide: `SELECT count(*)` por tabela crítica, `db:verify`, RLS habilitada, `app_client` sem `BYPASSRLS`.
5. Rode a suíte de RLS e uma leitura por organização contra a instância restaurada.
6. Só então aponte o app (trocar `DATABASE_URL` e redeploy) ou copie os dados necessários.
7. Registre: RPO real obtido, RTO real, o que faltou, ações.
8. Destrua a instância de teste após o relatório (com confirmação explícita; nunca no CI).

## 8. Segredos e acessos

- **Cofre:** produção em secret store do provedor + Doppler/Infisical para compartilhar entre máquinas; nada em `.env` versionado. `.env.example` só com chaves e comentários.
- **Separação por ambiente:** credenciais de staging não abrem produção; DSN de produção não existe na máquina do dev.
- **Menor privilégio no banco:** `app_client` (DML sob RLS, sem DDL), `app_migrator` (DDL, usado só pelo job), `app_readonly_support` (SELECT, time-boxed), `app_jobs` (pg-boss). Nenhum com `SUPERUSER`/`BYPASSRLS`.
- **Rotação:** senha de banco 90 dias; chave de sessão 180 dias com `kid` (dois válidos durante transição); Stripe/R2/WhatsApp 180 dias; tokens de serviço 90 dias; break-glass rotacionado após cada uso.
- **Acesso de suporte:** só via `support_access_grant` (org, solicitante, motivo, expira em ≤ 2 h), auditado, com o cliente notificado quando aplicável. Toda consulta fica em log com `request_id`. Sem acesso permanente a dados de cliente.
- **Break-glass:** requer fundador + testemunha, gera registro imutável em auditoria e revisão pós-uso em 48 h.
- **CI:** usa OIDC de curta duração quando disponível; nenhum secret de produção em PR de fork.

## 9. Custos estimados por faixa

> Estimativas em USD/mês, câmbio de referência R$ 5,50/US$. Valores de fornecedor variam por plano, região e uso — confirme antes de contratar.

| Item / premissa | 0–10 fazendas | 10–50 fazendas | 50–200 fazendas |
|---|---|---|---|
| Hospedagem app (Vercel Pro; banda e funções inclusas) | 20 | 20–60 | 60–200 |
| Postgres gerenciado (Neon; compute + storage + PITR) | 20–40 | 50–150 | 150–500 |
| Staging + branches de preview | 0–15 | 15–40 | 40–120 |
| Storage R2 (fotos, laudos) + egress | 1–5 | 5–20 | 20–80 |
| Sentry (erros) | 0–26 | 26–80 | 80–200 |
| PostHog (produto) | 0–20 | 20–60 | 60–200 |
| E-mail transacional + WhatsApp | 5–20 | 20–60 | 60–200 |
| Monitoramento/uptime/status page | 0–10 | 10–25 | 25–50 |
| CI (GitHub Actions além do free tier) | 0 | 0–20 | 20–60 |
| **Total estimado** | **~45–155** | **~165–515** | **~515–1.610** |
| Custo de infra por fazenda | ~10–15 | ~3–10 | ~3–8 |

Premissas: 1 foto por operação (200–400 kB comprimida), retenção de 90 dias no change log, 5–15 dispositivos por fazenda, pico de sync no fim do dia. Alertas de gasto: 70% e 90% do orçamento da faixa; revisão mensal. Alternativas se o custo sair da faixa: Neon serverless com autoscale, Supabase, R2 para tudo que for arquivo, e a opção B de hospedagem (§2).

## 10. Runbooks curtos

**10.1 Banco fora / indisponível**
Sinal: 5xx em massa, `connection refused/timeout`, healthcheck do banco falhando.
1. Confirme no painel do provedor (incidente regional? manutenção?).
2. Ative modo manutenção para escrita; PWA continua gravando local (offline é a proteção).
3. Verifique conexões esgotadas: mate queries longas (`pg_terminate_backend` em `pg_stat_activity` acima de 5 min, com cuidado).
4. Se o provedor está fora, comunique prazo e não troque de banco em pânico.
5. Ao voltar: valide `db:verify`, RLS, e monitore o dreno do outbox (pode vir em avalanche).
6. Pós: avaliar pooler, limites de conexão e retry com backoff no cliente.

**10.2 Migration falhou**
Sinal: job `db:migrate` vermelho; app não foi deployado.
1. **Não** rode `db:rollback` em produção. Leia o erro e o estado: `SELECT * FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 5;`
2. Se a migration é aditiva e falhou no meio, ela é idempotente? Se sim, reaplique após corrigir a causa (lock, timeout, constraint).
3. Se o schema ficou parcial, escreva hotfix forward em `db/hotfix/`, rode em staging primeiro.
4. Confirme com `db:verify` e com a suíte de RLS no banco afetado.
5. Só então libere o deploy do app. Registre a causa e adicione teste em `db:check`.

**10.3 Fila de sync travada**
Sinal: `sync.outbox.oldest_age` crescendo; push com erro repetido; `jobs.failed` > 0.
1. Identifique org/device: `SELECT org_id, count(*), min(created_at) FROM outbox GROUP BY 1 ORDER BY 1;` (ou métrica equivalente).
2. Verifique 5xx do endpoint e logs com o mesmo `request_id`.
3. Se for um lote venenoso (uma mutação que derruba o lote), isole com `client_mutation_id` e permita que o cliente siga (skip + fila de conflito), sem descartar dado.
4. Se for job parado, reinicie o worker pg-boss e confirme processamento.
5. Monitore até `oldest_age` < 5 min. Comunique o cliente se houver atraso visível.

**10.4 Pico de erros 5xx**
1. Confirme no Sentry qual release e rota concentram o erro.
2. Se começou após deploy: rollback do app (§5) — é a ação mais rápida e segura.
3. Se não há deploy recente: verifique dependência externa (banco, R2, Stripe) e flags ligadas nas últimas 24 h.
4. Desligue a flag suspeita; ative modo manutenção se a taxa passar de 10%.
5. Comunique e acompanhe até 30 min estável. Postmortem em 48 h.

**10.5 Vazamento de segredo**
1. **Rotacione primeiro, investigue depois.** Revogue a credencial no provedor (banco, Stripe, R2, sessão).
2. Invalide sessões se a chave de sessão vazou (`DELETE FROM session` ou rotação de `kid`).
3. Verifique uso indevido: logs de acesso do provedor, queries estranhas, egress de storage.
4. Remova do histórico apenas se necessário (git filter-repo) e force rotação de tudo que estava no mesmo arquivo.
5. Registre incidente LGPD se houver dado pessoal exposto (prazo legal de comunicação).
6. Adicione regra no gitleaks e revise permissões que permitiram o vazamento.

**10.6 Restore**
Siga §7. Regra: restaurar em instância nova, validar RLS e contagens, só então apontar o app. Nunca sobrescrever produção.

## 11. O que NÃO automatizar agora (e por quê)

| Não automatizar | Por quê | Gatilho para automatizar |
|---|---|---|
| Deploy automático em produção a cada merge | Time de 1 pessoa precisa de janela e checklist; rollback ainda é manual | ≥ 2 devs e suite E2E estável por 30 dias |
| `down migration` automático | Mascara erro e pode perder dado; expand/contract já cobre | Nunca em produção; só em dev |
| Auto-scaling agressivo de banco | Custo imprevisível em faixa de 0–10 clientes | 50+ fazendas com pico medido |
| Multi-região / failover automático | Complexidade e custo sem base de clientes | 99,9% contratual ou cliente enterprise |
| Restore automático agendado | Restore precisa de validação humana; automação só do *teste* trimestral | Após 2 ciclos manuais limpos |
| Rotação de segredo 100% automática | Integrações ainda mudam; risco de derrubar produção | R5, com cofre e OIDC estáveis |
| Pipeline de data warehouse/ETL | Perguntas ainda são de produto, não de BI | Métricas de negócio estabilizadas |
| Kubernetes / service mesh | Um app e um banco não justificam | Só com múltiplos serviços e time dedicado |
| Canary por porcentagem de tráfego | Flag por organização resolve o risco real | Muitas orgs e releases diários |
| Exclusão/expurgo automático de dados | LGPD exige revisão e auditoria; scripts destrutivos são manuais | Fluxo de exclusão validado juridicamente |

## 12. Pendências operacionais (R0)

- Criar scripts `typecheck`, `test`, `test:rls`, `db:check|apply|migrate|verify|lint` no `package.json`.
- Criar workflows em `.github/workflows/` (CI, nightly, secret scan) — fora do escopo desta tarefa.
- Provisionar projeto Neon (staging/prod) e bucket R2 por ambiente.
- Definir provedor de status page e canal de alerta (WhatsApp do fundador).
- Primeiro teste de restore antes do primeiro cliente pagante; depois, trimestral.
- Documentar `Dockerfile` mínimo como plano B de hospedagem e validar build no CI.
