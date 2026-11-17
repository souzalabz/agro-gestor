# Segurança e LGPD — AgroGestor

> Status: plano de segurança (R0) · Autoridade: este documento para política de segurança e privacidade
> Complementa `01-arquitetura.md` (§5 multi-tenancy, §10 segurança) e é testado por `07-qa.md`.
> Nada aqui está implementado até existir teste verde em CI. Onde há divergência entre este documento e o código, **o código é o bug**.

## 1. Ativos e dados sensíveis

O que um vazamento entre tenants expõe, ordenado por dano.

| Ativo | Exemplos | Sensibilidade | Onde vive | Retenção alvo |
|---|---|---|---|---|
| Dados pessoais de funcionários | nome, e-mail, telefone, papel, fazendas permitidas | Pessoal (LGPD) | `app_user`, `membership`, `membership_farm` | enquanto o vínculo existir + 5 anos (obrigação trabalhista) |
| Credenciais | hash scrypt de senha, hash SHA-256 de sessão | Crítico | `app_user.password_hash`, `session.token_hash` | sessão: expurgo no vencimento |
| Localização e geodados | GeoJSON de talhão/pasto, GPS de diário e apontamento | Pessoal + segredo comercial | JSONB nas entidades, `field_note` | conforme entidade; GPS de diário 24 meses |
| Financeiro | contas, transações, custo/ha, custo/@, rateio | Segredo comercial alto | `transaction`, `cost_allocation` (R3) | 5 anos |
| Documentos e anexos | fotos de diário, laudos, notas, receituário agronômico | Misto (pode conter PII de terceiros) | R2 sob `org/<org_id>/farm/<farm_id>/` | conforme entidade dona |
| Produção e rebanho | safras, produtividade, pesagens, sanidade, carência | Segredo comercial | tabelas de domínio | vida do tenant |
| Trilha de auditoria | quem viu/alterou o quê | Pessoal (registro de acesso) | `audit_log`, `change_log` | auditoria 5 anos; change_log 90 dias |
| Segredos de infraestrutura | `DATABASE_URL`, chave de sessão, credenciais R2/Stripe | Crítico | variáveis de ambiente do provedor | rotacionados por política (§7) |
| Chaves de API pública (R7) | token por organização | Crítico | hash em banco | até revogação |

Classificação operacional: **Público** (material de marketing) · **Interno** (código, métricas agregadas) · **Confidencial** (dados de tenant) · **Restrito** (credenciais, PII, financeiro). Regra: dado Restrito nunca aparece em log, analytics, mensagem de erro ou fixture de teste.

## 2. Modelo de ameaças

Fronteiras de confiança: navegador do cliente (não confiável, inclusive o IndexedDB), borda Next.js, banco, storage, integrações externas. O cliente **nunca** é fonte de verdade de autorização: todo pedido é reautorizado no servidor e no banco.

| ID | Ameaça | Vetor | Impacto | Controle preventivo | Controle detectivo |
|---|---|---|---|---|---|
| T-01 | Vazamento entre tenants | policy RLS ausente/errada, query sem contexto, cache compartilhado | Crítico (dados de outro cliente) | `org_id` em toda tabela + RLS `FORCE`; `asUser()` obrigatório; cache com chave por org | suíte de RLS no CI; amostragem de respostas com `org_id` divergente do contexto |
| T-02 | Escalada de papel | server action confia no papel do cliente; `role` editável no payload | Crítico | RBAC no servidor a partir do banco; Zod com lista fechada de papéis; trigger `guard_last_owner` | `audit_log` de `membership.role_changed` + alerta em promoção para `owner` |
| T-03 | Sequestro de sessão | XSS, cookie sem `httpOnly`, token em URL, device perdido | Alto | cookie `__Host-`, `Secure`, `httpOnly`, `SameSite=Lax`; token opaco 256 bits; rotação no login | sessão usada de dois ASN/IPs distintos; revogação em massa por usuário |
| T-04 | CSRF | mutação via `GET`, form cross-site, Server Action sem checagem de origem | Alto | `SameSite=Lax`; Origin/`Sec-Fetch-Site` validados em mutações; nenhum efeito colateral em `GET` | log de mutação com origem ausente/estranha |
| T-05 | IDOR com ID de outra org | troca de UUID na URL/body; confiar no `id` enviado | Crítico | toda leitura por `id` filtra por `org_id`/`farm_id` via RLS; FK composta; 404 (não 403) para não confirmar existência | taxa de 404 por usuário; teste de autorização por entidade |
| T-06 | Abuso de `SECURITY DEFINER` | função com `search_path` manipulado, sem validar `app.user_id`, aceita `org_id` como parâmetro | Crítico | `SET search_path = pg_catalog, public`; valida membership internamente; nunca aceita `org_id` do cliente; `REVOKE EXECUTE` de `PUBLIC` | revisão obrigatória em PR + teste dedicado (`RLS-15`) |
| T-07 | Força bruta de senha | credential stuffing, baixa entropia, sem rate limit | Alto | scrypt (§3), rate limit por conta e por IP, atraso progressivo, bloqueio temporário | contagem de falhas por conta; alerta em pico de 401 |
| T-08 | Enumeração de e-mail | cadastro/recuperação responde "usuário não existe" | Médio | resposta uniforme ("se a conta existir, enviaremos..."), tempo constante | métricas de taxa de resposta por endpoint |
| T-09 | Upload malicioso | arquivo executável, SVG com script, polyglot, zip bomb, nome com path traversal | Alto | validação de MIME real (magic bytes), extensão allowlist, limite de tamanho, re-encode de imagem, key gerada pelo servidor, `Content-Disposition: attachment`, bucket sem execução | varredura antivírus (R2+); alerta em rejeição repetida |
| T-10 | Exportação indevida | `readonly`/`field_worker` exporta base inteira; link de exportação sem expiração | Alto | exportação restrita a `owner`/`admin`; auditoria `data.exported`; URL assinada ≤ 15 min; limite diário | relatório de exportações por usuário e volume |
| T-11 | Insider (operador interno) | acesso de suporte sem justificativa, `asService()` amplo | Alto | `asService()` só em rotina nomeada e auditada; acesso de suporte com consentimento registrado e janela curta; produção sem console livre | todo uso de `asService()` gera linha de auditoria imutável |
| T-12 | Device perdido/roubado | PWA com IndexedDB cheio de dados do tenant e sessão válida | Alto | escopo offline mínimo por fazenda; expiração de sessão; revogação de device pelo admin; sem "lembrar senha" no navegador | lista de devices com último sync; revogação dispara auditoria |

## 3. Autenticação e sessão

| Item | Decisão (plano R0) |
|---|---|
| Hash de senha | `scrypt`, N=2^15, r=8, p=1, salt aleatório de 16 bytes, chave de 64 bytes; parâmetros gravados na string (`scrypt$N$r$p$salt$hash`) para permitir upgrade |
| Comparação | `timingSafeEqual`; nunca comparar string de hash com `===` |
| Política de senha | mínimo 10 caracteres, bloqueio de senhas vazadas conhecidas (lista local), sem regra de composição obrigatória |
| Token de sessão | 32 bytes de CSPRNG, base64url; **armazenado apenas como SHA-256**; lookup pelo hash |
| Cookie | `__Host-ag_session`; `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, sem `Domain` |
| Expiração | idle 14 dias (renovado por atividade), absoluta 30 dias; ação sensível (trocar e-mail, remover owner, exportar) exige reautenticação se a sessão tem > 12 h |
| Rotação | novo token a cada login, troca de senha, mudança de papel e troca de organização; tokens antigos revogados na mesma transação |
| Revogação | logout apaga a sessão; remoção de membership revoga todas as sessões do usuário naquela org; "sair de todos os dispositivos" disponível |
| Limite de tentativas | 5 falhas/conta → atraso de 1 min; 10 → 15 min; 20 → bloqueio com desbloqueio por e-mail; limite paralelo por IP; resposta e tempo uniformes |
| Recuperação | token de uso único, 30 min, hash no banco, invalida sessões existentes |
| Convite | token de uso único, 7 dias, vinculado a `(org_id, email)`; aceite exige e-mail correspondente |
| MFA | fora do R0; TOTP obrigatório para `owner` a partir do R5 (decisão aberta) |

Regra de ouro: **autenticação prova identidade, não autoriza nada**. Toda requisição autenticada recarrega `membership` do banco — nunca do token, do JWT ou do IndexedDB.

## 4. Autorização

Duas camadas independentes e redundantes:

1. **RBAC na aplicação** (`lib/rbac.ts`): decide se a ação existe para o papel e devolve mensagem clara. Não substitui RLS.
2. **RLS no banco**: última linha, sempre ativa para `app_client`. Se o RBAC tiver bug, o banco ainda barra.

### Regra de ouro da conexão

```sql
BEGIN;
SET LOCAL ROLE app_client;                       -- sem BYPASSRLS
SET LOCAL app.user_id = '<uuid da sessão>';
-- opcional: SET LOCAL app.active_org_id
-- ... queries ...
COMMIT;
```

- Conexão de aplicação **não** é owner das tabelas e **não** é superuser (superuser ignora RLS por definição).
- `FORCE ROW LEVEL SECURITY` em tabelas de tenant, para o caso de o owner ser usado por engano.
- Sem `app.user_id`, `app.my_org_ids()` retorna vazio → 0 linhas (fail-closed), nunca erro que revele schema.
- `asService()` usa outro usuário de banco, só em rotinas administrativas nomeadas (expurgo, migration, suporte), cada uso auditado.

### Matriz papel × recurso (R0–R3)

Legenda: **RW** lê/escreve · **R** só lê · **RO** lê o próprio · **–** sem acesso · *sujeito ao escopo de fazenda*.

| Recurso | owner | admin | manager | agronomist | field_worker | finance | readonly |
|---|---|---|---|---|---|---|---|
| Organização (dados, plano) | RW | R | – | – | – | – | – |
| Fazendas | RW | RW | RW* | R* | R* | R* | R* |
| Equipe, convites, papéis | RW | RW | R | – | – | – | – |
| Escopo de fazenda por membro | RW | RW | – | – | – | – | – |
| Talhão, pasto, safra, cultura | RW | RW | RW* | RW* | R* | R* | R* |
| Operação de campo, diário | RW | RW | RW* | RW* | RW* | R* | R* |
| Animal, lote, pesagem, sanidade | RW | RW | RW* | RW* | RW* | R* | R* |
| Estoque e movimentos | RW | RW | RW* | RW* | RW* | R* | R* |
| Financeiro (R3) | RW | RW | R* | – | – | RW | R* |
| Exportação de dados | RW | RW | – | – | – | – | – |
| Auditoria | R | R | – | – | – | – | – |
| Dispositivos/sync | RW | RW | R | RO | RO | RO | RO |
| Exclusão da organização | RW | – | – | – | – | – | – |

Regras adicionais:
- Ninguém altera o próprio papel nem concede papel superior ao seu (exceto `owner`).
- `readonly` e `finance` nunca escrevem em tabela operacional; `finance` escreve só no contexto Financeiro (R3).
- `field_worker` não lê auditoria nem financeiro, mesmo na própria fazenda.
- Toda entidade criada por usuário com escopo de fazenda precisa de `farm_id` dentro do escopo — validado na aplicação **e** por policy.

### Integridade cruzada

- FK composta `(id, org_id)` (e `(id, org_id, farm_id)` quando aplicável) impede referenciar registro de outro tenant mesmo com policy correta.
- `INSERT` calcula `org_id`/`farm_id` do contexto, nunca do payload; se o payload divergir do contexto, 422 e evento de segurança.
- `SECURITY DEFINER` só existe para operações que precisam ignorar RLS pontualmente (ex.: contagem agregada, aceite de convite). Requisitos: `search_path` fixo, validação explícita de membership, sem `org_id` como parâmetro, `EXECUTE` revogado de `PUBLIC`.

## 5. LGPD

Papéis: o **produtor é controlador**; o AgroGestor é **operador** dos dados da fazenda, e **controlador** dos dados de conta e cobrança. Contrato e anexo de tratamento por tenant são pré-requisito do R5.

| Tema | Decisão |
|---|---|
| Base legal | Execução de contrato (operação da conta); legítimo interesse (segurança, antifraude, melhoria do produto); obrigação legal (fiscal, trabalhista); consentimento apenas onde não há outra base |
| Minimização | Só coletar o necessário para a operação: sem CPF de funcionário no R0, sem geolocalização contínua, GPS opcional, sem foto obrigatória |
| Dados de funcionário | O produtor informa; o consentimento do empregado **não** é base principal (subordinação). Base: execução de contrato de trabalho + legítimo interesse do empregador, informado por aviso de privacidade no primeiro acesso |
| Direitos do titular | Acesso, correção, portabilidade (export JSON/CSV), exclusão, informação sobre compartilhamento; canal único (`privacidade@`) com prazo de 15 dias e registro de atendimento |
| Exportação | por organização (owner/admin), pacote completo em JSON + anexos, URL assinada curta, auditada como `data.exported` |
| Exclusão | soft delete de cadastros; exclusão de organização: exportação prévia obrigatória, 30 dias de carência, depois anonimização e remoção de anexos; backups expiram em até 30 dias |
| Retenção | ver tabela abaixo; expurgo por job idempotente e auditado |
| Anonimização | substituir PII por pseudônimo estável (`usr_<hash>`) preservando integridade referencial; nunca "anonimizar" só a coluna de nome |
| Subprocessadores | lista pública mantida na política de privacidade; aviso com 30 dias de antecedência em mudança relevante |
| Transferência internacional | preferir região Brasil (`sa-east-1`) para banco e storage; onde houver EUA, usar cláusulas contratuais padrão + avaliação de impacto documentada |
| Encarregado (DPO) | nome e contato publicados; canal interno para dúvidas e incidentes |
| Registro de operações (ROPA) | planilha versionada: finalidade, base legal, categorias de dados, destinatários, retenção, transferência |
| RIPD | obrigatório antes do R5 para billing e para qualquer feature de geolocalização contínua |

| Dado | Retenção | Justificativa |
|---|---|---|
| Conta e membership | vínculo + 5 anos | obrigação legal/trabalhista |
| Sessões | até expiração (máx. 30 dias) | segurança |
| `audit_log` | 5 anos | defesa e prescrição |
| `change_log` | 90 dias | sync (full resync depois) |
| Financeiro | 5 anos | obrigação fiscal |
| Anexos | vida da entidade + 90 dias após exclusão | rastreabilidade |
| Backups | 30 dias (PITR 7 dias) | recuperação |
| Logs de aplicação | 90 dias, sem PII | operação |
| Analytics | 24 meses, agregado | produto |

## 6. Auditoria

| Registrar sempre | Nunca registrar |
|---|---|
| login, logout, falha de login (com motivo genérico) | senha, hash, token de sessão, token de convite |
| criação/alteração de papel, convite, aceite, remoção | corpo completo de requisição com PII |
| criação/alteração/exclusão de entidade sensível (com diff de campos permitidos) | coordenadas GPS em log de aplicação |
| exportação de dados e quem exportou | conteúdo de anexos |
| acesso de suporte (`asService()`) com justificativa | chaves de API, `DATABASE_URL` |
| troca de organização ativa | dado financeiro em texto claro |
| uso de `SECURITY DEFINER` relevante | e-mail completo em log (usar hash ou domínio) |
| incidentes de autorização (403/404 suspeito) | IP em claro por tempo indeterminado (armazenar truncado/hash) |

Formato mínimo: `id`, `org_id`, `actor_user_id`, `action`, `entity_type`, `entity_id`, `before`/`after` (só campos auditáveis), `occurred_at`, `request_id`, `origin` (ip truncado, user agent reduzido). Append-only: sem `UPDATE`/`DELETE` para `app_client`; escrita só por trigger/função. Acesso ao log restrito a `owner`/`admin` da organização e ao time interno com justificativa. Não há "modo invisível": toda ação administrativa interna aparece para o cliente na própria trilha.

## 7. Backup, restauração, ambientes e segredos

| Item | Política |
|---|---|
| Backup | PITR contínuo + snapshot diário; retenção 7 dias PITR e 30 dias snapshot; criptografado em repouso |
| Restauração | ensaio trimestral em ambiente isolado; RPO 15 min, RTO 4 h; resultado registrado com data e responsável |
| Storage | versionamento leve + ciclo de vida; exclusão de objeto só após confirmação lógica no banco |
| Ambientes | local (PGlite), testes (PGlite efêmero), staging (sintético), produção. Nunca restore de produção para staging sem anonimização |
| Segregação de credenciais | uma credencial por ambiente; produção inacessível a partir de staging; sem credencial compartilhada entre pessoas |
| Gestão de segredos | cofre do provedor (Vercel/Doppler), sem segredo em repositório; `.env.example` só com chaves vazias; varredura de segredo no CI (gitleaks) bloqueia merge |
| Rotação | chave de sessão a cada 90 dias e em suspeita; credenciais de banco a cada 180 dias; revogação imediata na saída de pessoa do time |
| Acesso a produção | mínimo privilégio, MFA no provedor, sem acesso direto ao banco por padrão; `psql` de produção exige aprovação e é auditado |

## 8. Resposta a incidente

| Fase | Ação | Responsável | Prazo |
|---|---|---|---|
| Detecção | alerta, relato de cliente ou revisão de auditoria; abrir registro com ID | plantão | imediato |
| Contenção | revogar sessões/tokens, desabilitar integração, bloquear IP, isolar tenant | engenharia | ≤ 1 h (crítico) |
| Erradicação | correção com teste de regressão **antes** do deploy | engenharia | conforme severidade |
| Recuperação | restore/PITR quando houver perda; validação de integridade por tenant | engenharia + produto | ≤ 4 h (RTO) |
| Comunicação interna | cliente afetado, com fatos confirmados e próximo passo | fundador | ≤ 24 h |
| ANPD | notificação de incidente com risco relevante | encarregado | 3 dias úteis |
| Titulares | comunicação quando houver risco relevante | encarregado | junto da ANPD |
| Pós-incidente | post-mortem sem culpa, ação com dono e prazo, teste novo no CI | time | ≤ 7 dias |

Evidências: preservar `audit_log`, logs de acesso, `request_id`, janela temporal e snapshots antes de qualquer limpeza. Nunca apagar log durante investigação. Severidade: **S1** vazamento entre tenants ou perda de dado → incidente aberto e release congelado; **S2** exposição restrita ou indisponibilidade > 1 h; **S3** falha de controle sem exposição confirmada.

## 9. Checklist de segurança antes de cada release

- [ ] Todos os testes de RLS de `07-qa.md` verdes, incluindo fail-closed sem contexto.
- [ ] Toda tabela nova tem `org_id`, RLS habilitada, `FORCE ROW LEVEL SECURITY` e policy testada.
- [ ] Nenhuma query de tenant sem `asUser()`; nenhum `asService()` novo sem auditoria e justificativa.
- [ ] Funções `SECURITY DEFINER` revisadas: `search_path`, `EXECUTE`, validação de membership.
- [ ] Server actions validam entrada com Zod e reautorizam no servidor; nenhum papel vindo do cliente.
- [ ] Cookies e cabeçalhos conferidos (HSTS, `X-Content-Type-Options`, CSP sem `unsafe-inline` desnecessário).
- [ ] Upload: MIME real, limite de tamanho, nome gerado pelo servidor, URL assinada curta.
- [ ] Exportação e exclusão auditadas; retenção e expurgo com job testado.
- [ ] Logs revisados por amostragem: nenhuma PII, token ou coordenada.
- [ ] Nenhum segredo novo no repositório; `.env.example` atualizado só com nomes.
- [ ] Dependências sem CVE crítico conhecido; lockfile commitado.
- [ ] Restore ensaiado desde o último release (ou data registrada do último ensaio).
- [ ] Ameaça nova adicionada ao modelo (§2) quando o release cria nova superfície (ex.: billing, integração, API).
