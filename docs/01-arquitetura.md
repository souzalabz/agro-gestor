# Arquitetura — AgroGestor

> Status: decisões iniciais (R0) · Autoridade: este documento + ADRs em `docs/adr/`
> Qualquer mudança estrutural exige ADR novo; não edite decisões já aceitas sem registrar a substituição.

## 1. Requisitos que moldam a arquitetura

| Requisito | Consequência técnica |
|---|---|
| Offline obrigatório no campo | PWA + banco local (IndexedDB) + outbox + motor de sync |
| Multi-tenant (SaaS) | `org_id` em tudo, RLS no Postgres, storage por tenant, auditoria |
| Operação mista (grão + gado) | Modelo de custo unificado; eventos de domínio por atividade |
| Celular antigo, sinal ruim | Payloads pequenos, compressão, cache agressivo, UI leve |
| Confiança no dado | Eventos imutáveis, trilha de auditoria, conflito explícito |
| LGPD | Minimização, exportação, exclusão, retenção, logs sem PII |
| Time pequeno | Monólito modular, poucos serviços, automação desde o início |

## 2. Contexto (C4 nível 1)

```
Produtor / equipe do campo (celular, PWA)        Escritório (desktop, navegador)
                    \                              /
                     \                            /
                  [ AgroGestor — Next.js 15 ]
                     |         |          |
              [ Postgres ]  [ Storage ]  [ Jobs ]
                     |
              (futuro) integrações: clima, satélite, contábil, WhatsApp
```

Fora do sistema nesta fase: ERP contábil do cliente, balanças/RFID, telemetria de máquina.

## 3. Containers (C4 nível 2)

| Container | Responsabilidade | Tecnologia |
|---|---|---|
| **Web app** | UI server-rendered, server actions, API interna | Next.js 15 App Router, TS, Tailwind v4 |
| **Motor offline** | Cache local, outbox, sync worker (no navegador) | Dexie/IndexedDB, Service Worker |
| **API de sync** | Push idempotente, pull por change feed | Route handlers + Zod |
| **Banco** | Dados transacionais, RLS, auditoria | PostgreSQL 15+ |
| **Storage** | Fotos, laudos, notas | S3-compatível (R2) |
| **Jobs** | Relatórios, lembretes, expurgo de change log | pg-boss (R2+) |
| **Observabilidade** | Erros, produto, logs | Sentry, PostHog, logs JSON |

## 4. Stack decidida

| Camada | Escolha | Motivo | Reversível? |
|---|---|---|---|
| Framework | Next.js 15 (App Router) | SSR, server actions, PWA no mesmo deploy | Custo médio |
| Linguagem | TypeScript estrito | Contratos e refactor seguro | Baixo |
| Estilo | Tailwind v4 + componentes próprios | Controle total, sem runtime extra | Baixo |
| Banco | PostgreSQL 15+ | RLS, JSONB, janelas, robustez | Alto custo |
| ORM | Drizzle | SQL-first, migrações versionadas | Médio |
| Auth | Sessão opaca em cookie httpOnly + scrypt | Zero dependência externa no R0; auditável | Médio (Auth.js/Clerk depois) |
| Runtime local | Postgres (VPS/Supabase) | Mesmo banco de produção desde o dev | Médio |
| Testes | PGlite (Postgres em WASM) | Roda sem Docker; mesmo dialeto e RLS | Baixo |
| Prod | Postgres gerenciado ou VPS (Neon/Supabase/RDS) | Backup, PITR, escala | Médio |
| Storage | Cloudflare R2 | Custo e egress | Baixo |
| Fila | pg-boss | Sem infra extra; transacional | Baixo |
| Billing | Stripe | Assinatura, dunning, notas | Médio |
| CI/CD | GitHub Actions + Vercel | Velocidade para time pequeno | Baixo |

## 5. Multi-tenancy

```
organization (conta/assinatura)
 └── farm (1..n)
      ├── field / pasture / season / lot / warehouse
      └── operações, animais, estoque...
app_user ── membership(role, farm scope) ── organization
```

- **Isolamento:** toda tabela de tenant tem `org_id`; RLS habilitado; políticas baseadas em `app.my_org_ids()` e `app.my_farm_ids()`.
- **Escopo por fazenda:** `membership_farm` limita um membro a fazendas específicas. Ausência de linhas = todas as fazendas da organização.
- **Contexto da requisição:** a conexão do app faz `set local role app_client` e `set local app.user_id = '<uuid>'` dentro da transação. Sem a variável, o acesso é negado (fail-closed).
- **Sessão:** guarda `active_org_id` para o usuário que pertence a mais de uma organização; troca de organização é ação explícita e auditada.
- **Storage:** prefixo `org/<org_id>/farm/<farm_id>/...`; URL assinada de curta duração.
- **Integridade cruzada:** FK composta `(id, org_id)` impede que uma linha referencie registro de outra organização.

## 6. Camadas da aplicação

```
app/            rotas, layouts e server actions (borda HTTP)
components/     UI (server-first; client apenas com interação)
lib/            auth, sessão, RBAC, validação, formatação
server/         regras de aplicação (casos de uso)
db/             schema Drizzle, cliente, migrações
docs/           arquitetura, ADRs, schema SQL canônico
tests/          RLS, domínio, sync
```

Regras:
- Server Action nunca acessa o banco sem `asUser()` (RLS ativa) ou `asService()` (rotina administrativa explícita).
- Regra de negócio não mora em componente React.
- Toda entrada é validada com Zod na borda; o banco valida de novo (constraints + RLS).

## 7. Sincronização (visão geral)

Detalhe completo em `03-sync-offline.md`. Resumo:

1. Cliente grava localmente + enfileira mutação no outbox.
2. Worker envia lote com `client_mutation_id` (idempotente).
3. Servidor valida, aplica sob RLS e registra em `change_log`.
4. Cliente faz pull incremental por `seq` (`device.last_sync_seq`).
5. Conflito de versão retorna 409 e vira linha em `sync_conflict` para revisão.
6. Eventos imutáveis (pesagem, movimento, apontamento) não conflitam — só deduplicam.

## 8. Ambientes

| Ambiente | Banco | Objetivo |
|---|---|---|
| Local | Postgres na VPS/Supabase | Desenvolvimento com o mesmo motor da produção |
| Testes | PGlite em diretório temporário | CI determinístico |
| Staging | Postgres gerenciado + dados sintéticos | Ensaio de migration e regressão |
| Produção | Postgres gerenciado/VPS + PITR | Clientes reais |

Paridade: mesmo SQL, mesmas policies, mesmos testes. O PGlite é usado apenas nos
testes automatizados e para exportar dados antigos; o runtime exige Postgres.

## 9. Não-funcionais (metas iniciais)

| Atributo | Meta |
|---|---|
| Primeiro carregamento (4G) | ≤ 2,5 s (LCP) |
| Ação de campo | gravar < 100 ms localmente |
| Push de sync | lote de 50 mutações ≤ 1,5 s |
| Pull | 500 mudanças por página, cursor `seq` |
| Disponibilidade | 99,5% no R1; 99,9% a partir do R5 |
| RPO / RTO | 15 min / 4 h |
| Retenção de change log | 90 dias (depois: full resync) |
| Tamanho do pacote offline | ≤ 5 MB por fazenda (sem fotos) |

## 10. Segurança (resumo)

- Senha com `scrypt` (salt por usuário, parâmetros registrados no hash).
- Sessão opaca de 256 bits, armazenada como hash SHA-256; cookie `httpOnly`, `secure`, `sameSite=lax`.
- CSRF mitigado por `sameSite` + verificação de origem em mutações sensíveis.
- RLS como última linha de defesa; RBAC na aplicação para mensagens claras.
- Auditoria append-only em tabelas sensíveis.
- Segredos fora do código; `.env.example` sem valores reais.
Detalhe e modelo de ameaças em `04-seguranca-lgpd.md`.

## 11. Decisões registradas (ADRs)

| ADR | Tema |
|---|---|
| 0001 | Postgres + RLS como isolamento multi-tenant |
| 0002 | Offline-first com PWA (não app nativo no início) |
| 0003 | Modelo de tenancy organização → fazenda |
| 0004 | IDs gerados no cliente (UUIDv7) e idempotência |
| 0005 | Eventos append-only e saldos derivados |
| 0006 | Autenticação por sessão opaca no R0 |
| 0007 | Geo em JSONB (GeoJSON) no R1; PostGIS como opção futura |

## 12. Riscos arquiteturais

| Risco | Sinal de alerta | Mitigação |
|---|---|---|
| Complexidade de sync explode | Muitos conflitos por fazenda | Eventos imutáveis, escopo por entidade, testes de caos |
| RLS mal escrita vira vazamento | Teste de isolamento falhando | Matriz de testes obrigatória no CI |
| Monólito vira emaranhado | Import cruzado entre módulos | Limites de contexto e pastas por domínio |
| PGlite ≠ Postgres de produção | Migration passa local e falha em prod | CI roda também contra Postgres real |
| Custo de storage de fotos | Egress e armazenamento crescendo | Compressão no cliente, ciclo de vida no R2 |
| Dependência da Vercel | Custo/lock-in | Deploy Docker alternativo documentado |

## 13. Custos (ordem de grandeza, até 50 fazendas)

| Item | Mensal |
|---|---|
| Postgres gerenciado | US$ 20–60 |
| Hospedagem (Vercel Pro) | US$ 20 |
| Storage R2 + egress | US$ 5–15 |
| Sentry + PostHog | US$ 0–30 |
| E-mail/WhatsApp | US$ 10–30 |
| **Total** | **US$ 55–155** |

## 14. Estrutura de pastas (alvo)

```
app/
  (auth)/login, (auth)/cadastro, convite/[token]
  (app)/painel, fazendas, equipe, auditoria, configuracoes
  api/sync/push, api/sync/pull
components/
  ui/            botões, inputs, cards, badges...
  app-shell.tsx
lib/
  auth.ts, session.ts, rbac.ts, password.ts, validation.ts
server/
  services/      regras de aplicação por contexto
db/
  schema.ts, client.ts, migrate.ts, seed.ts, migrations/
docs/
  adr/, db/, *.md
tests/
  rls/, sync/, domain/
```
