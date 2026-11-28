# AgroGestor

Gestão de fazenda **mista** (agricultura + pecuária) para o produtor brasileiro. Web (PWA), **offline-first**, multi-tenant.

> **Status:** R0–R5 funcionais · R6 iniciado (exportação contábil). Gateway de pagamento fora do escopo atual.
> Nome de trabalho — identidade visual ainda não definida.

## O produto em uma frase

Registre no campo em dois toques, mesmo sem sinal; o custo por hectare e por arroba aparece sozinho.

## Por que existe

O produtor controla a fazenda com caderno, planilhas e WhatsApp. O resultado é custo desconhecido, estoque fantasma, sanidade sem rastreio e decisão no escuro. Os sistemas existentes não são usados no campo: exigem internet, são desktop e falam a língua do ERP.

## Escopo por release

| Release | Entrega |
|---|---|
| R0 | Fundação: auth, organização, fazenda, equipe, RLS, auditoria |
| R1 | Núcleo offline: cadastros, apontamento, pesagem, diário, sync |
| R2 | Agricultura, pecuária (sanidade/reprodução), estoque |
| R3 | Financeiro, custo/ha, custo/@ |
| R4 | Dashboards, relatórios, frota |
| R5 | SaaS comercial: planos, billing, onboarding |
| R6 | Clima, satélite, contábil, WhatsApp |
| R7 | API pública, nativo opcional |

Detalhe em [`docs/09-roadmap.md`](docs/09-roadmap.md).

## Arquitetura (resumo)

- **Next.js 15** (App Router) + TypeScript + Tailwind v4 — UI server-first, mobile-first.
- **PostgreSQL** com **RLS** em todas as tabelas de tenant; RBAC na aplicação como camada amigável.
- **Offline-first**: IndexedDB + outbox + push idempotente + pull por `change_log`.
- **Eventos append-only** (pesagem, movimento de estoque); saldos derivados.
- **UUIDv7 no cliente** e `client_mutation_id` para idempotência.
- **PostgreSQL** obrigatório no runtime; **PGlite** apenas nos testes automatizados.

Decisões: [`docs/adr/`](docs/adr).

## Estrutura

```
app/          rotas e server actions
components/   UI (server-first)
lib/          auth, sessão, RBAC, validação
server/       casos de uso
db/           schema, cliente, migrations, seed
docs/         arquitetura, ADRs e SQL canônico
tests/        RLS, domínio, sync
```

## Começando

```bash
npm install
cp .env.example .env.local
# edite DATABASE_URL no .env.local com a conexão do Postgres/Supabase
npm run db:migrate           # aplica docs/db (via runner)
npm run db:seed              # opcional: organização de demonstração em dev
npm run db:promote-admin -- email@exemplo.com  # acesso ao /admin
npm run dev
```

Abra `http://localhost:3000`. Credenciais do seed:

| Perfil | E-mail | Senha | Acesso |
|---|---|---|---|
| Proprietário | `demo@agrogestor.app` | `demo12345` | todas as fazendas |
| Trabalhador de campo | `capataz@agrogestor.app` | `campo12345` | somente a Sede |

Verificações:

```bash
npm test          # 87 testes: domínio, sync, RLS e segurança (PGlite efêmero)
npm run db:verify # migrations + isolamento RLS em PGlite efêmero
npm audit         # dependências
npm run build
```

O PGlite não é mais usado pelo runtime. O diretório `.pglite/` antigo é apenas
fonte para exportar dados antigos; o app exige `DATABASE_URL`.

### Migrar para PostgreSQL na VPS

O runbook completo (provisionamento, papéis, cutover, backup e rollback) está em
[`docs/16-postgres-vps.md`](docs/16-postgres-vps.md). O fluxo curto é:

```bash
# na máquina com o PGlite, com dev/start parados
npm run db:export
npm run db:verify-dump

# na VPS, com o schema migrado e o app parado
DATABASE_URL='postgres://...' npm run db:import -- --file=/tmp/agrogestor-data.sql
```

O import confere contagens, órfãos e RLS; ele não deve ser rodado contra um banco
com dados sem `--truncate`. Em produção, `DATABASE_URL` e `APP_URL` são
obrigatórios.

### GitHub + Vercel

O passo a passo para publicar no GitHub, importar na Vercel e conectar no
Postgres da VPS (ou em um gerenciado compatível) está em
[`docs/17-vercel-github.md`](docs/17-vercel-github.md).

Resumo:

```bash
git remote add origin git@github.com:SEU_USUARIO/agrogestor.git
git push -u origin main
```

Na Vercel, configure `DATABASE_URL`, `DATABASE_SSL=verify-full` e `APP_URL`.
A Vercel **não** executa PGlite e não enxerga `127.0.0.1`; o Postgres precisa de
um endpoint com TLS. Migrations e import rodam fora do build, com
`agro_migrator`.

Se o banco for **Supabase**, siga [`docs/18-supabase.md`](docs/18-supabase.md):
use a conexão de sessão para migrations/import e o transaction pooler
(`agro_app.<ref>`, porta 6543) no runtime da Vercel. Antes de tudo, rode
`npm run db:doctor` com a conexão de sessão para conferir `CREATEROLE`/
`BYPASSRLS`.

Em produção, `DATABASE_URL` e `APP_URL` são obrigatórios. Não existe mais fallback
para PGlite no runtime; sem a conexão o processo falha com mensagem explícita.
Para rodar o build de produção localmente, use um Postgres real (VPS/Supabase).

## O que já funciona no R0

- Cadastro cria usuário, organização em avaliação, vínculo de proprietário e fazenda inicial.
- Cadastro por convite entra direto na organização, sem criar conta órfã.
- Login/logout com sessão opaca (cookie httpOnly), expiração por inatividade e revogação.
- Organização com convite por link (7 dias), aceite e troca de papel.
- Escopo por fazenda no banco (RLS): o trabalhador de campo vê apenas a Sede.
- Fazendas: criação, edição com controle de versão e arquivamento (soft delete).
- Auditoria append-only visível para proprietário e administrador.
- Painel com indicadores, checklist de ativação e atividade recente.

## R1 em andamento

Já existe a fundação do offline:

- **PWA**: manifest instalável, ícone, service worker com página `/offline` e aviso de conexão.
- **Cliente offline (Dexie/IndexedDB)**: espelho de fazendas, talhões, pastos, lotes, animais, pesagens, insumos, depósitos, movimentos, operações e diário; outbox persistente com UUIDv7; sincronização ao abrir o app, ao voltar a conexão, ao retomar a aba e a cada minuto; logout limpa os dados locais do aparelho.
- **Diário de campo** (`/diario`): registra sem sinal, mostra `Pendente`/`Sincronizado`/`Falha`, permite sincronizar na hora e baixar os dados novamente.
- **Rebanho** (`/rebanho`): cadastro de animal por brinco, cadastro de lote e movimentação de animal com histórico, todos offline, com GMD calculado no próprio aparelho.
- **Estoque** (`/estoque`): insumos, depósitos e movimentos de entrada/saída, com saldo calculado localmente e alerta de estoque mínimo.
- **Lavoura** (`/lavoura`): cadastro de talhão e apontamento de operação (plantio, pulverização, adubação, colheita) por talhão, com área e observações, tudo offline.
- **Bootstrap**: a primeira sincronização baixa cadastros + eventos recentes em um pacote único e segue pelo `last_seq`, sem varrer o change feed desde o início.
- **Conflitos**: edição de animal com controle de versão (`row_version`); se outra pessoa alterar antes, o aparelho mostra o conflito, permite reaplicar com a versão atual (o conflito de origem é encerrado) ou descartar (o registro é dispensado), e o escritório revisa em `/conflitos`.
- **Chip de sincronização** no shell: offline, pendências, conflitos, erro e “tudo sincronizado”.
- **API de sync** (`/api/v1/sync`):
  - `GET /pull?since=<seq>&limit=500&farm_id=` — change feed incremental com RLS;
  - `POST /push` — lote idempotente de animal, lote, movimentação de animal, insumo, depósito, movimento de estoque, talhão, operação de campo, pesagem e diário, com resultado por item (`applied`, `duplicate`, `rejected`);
  - `org_id` opcional usa a organização ativa da sessão.
- **Escopo no change feed**: a migration `0003_sync_scope.sql` impede que um membro restrito receba fazendas fora do seu escopo pelo sync.
- **Testes**: 84 casos; a suíte de caos cobre **15 dos 20 cenários** (os 5 restantes e o plano estão em `docs/14-caos.md`).

Ainda falta para fechar o R1: os 5 cenários de caos dependentes de navegador/retenção de cursor.

## R2 — operação completa

- **Sanidade** (`/sanidade`): vacinação, vermifugação e tratamento por animal, com dose, data e **carência**; a data de liberação é calculada no aparelho, com badge “Carência até”, e o registro funciona offline.
- **Reprodução** (`/reproducao`): cio, inseminação/IATF, diagnóstico de gestação (prenhe/vazia), parto e aborto por matriz; histórico local e sincronização offline.
- **Estoque avançado** (`/estoque`): entrada com **custo unitário**, **transferência** entre depósitos (movimento duplo atômico) e **contagem de inventário** com ajuste calculado no servidor.
- **Colheita** (`/colheita`): quantidade por talhão e safra, produtividade em **sc/ha** e fechamento automático por rótulo de safra (área, sacas e média).
- **Importação** (`/importar`): CSV de talhões, animais e estoque inicial, com prévia, validação linha a linha e entrada direta na fila offline.
- Migrations `0004_health.sql`, `0005_reproduction.sql` e `0006_harvest.sql`, com RLS por fazenda e change feed.

## R3 — financeiro

- **Financeiro** (`/financeiro`): contas a pagar e a receber com vencimento, valor, categoria, fazenda e centro de custo; resumo local de **a pagar**, **a receber**, **vencido** e **saldo liquidado**.
- **Caixa e bancos**: contas com saldo inicial; a liquidação vincula a conta de caixa e muda o status para paga no aparelho.
- **Fluxo de caixa**: saldo em caixa, realizado do mês e projeção de 30 dias, com tabela mensal separando entradas/saídas realizadas e títulos em aberto.
- **Centros de custo** por organização, fazenda, talhão ou lote, prontos para custo/ha e custo/@.
- **Custo por hectare** (`/custos`): rateio pelo centro de custo do talhão, estrutura da fazenda separada, custos de lote fora do custo/ha e **origem de cada número** com os lançamentos que compõem o valor. Número incompleto é explícito, nunca R$ 0 silencioso.
- **Custo por arroba** (`/custos`): peso vivo mais recente por animal, **rendimento de carcaça por categoria** (parâmetro ajustável, com sugestão de 50%), arrobas produzidas e custo por arroba do lote, com origem nos lançamentos.
- **Conciliação bancária** (`/financeiro/conciliacao`): importa extrato **OFX**, deduplica pelo FITID, mostra entradas/saídas e concilia com títulos em aberto — a conciliação baixa o título e atualiza o fluxo de caixa; também permite ignorar lançamentos.
- **Margem** (`/margem`): receita menos custo por **safra, lote e atividade**, com percentual, lançamentos fora da visão separados e origem de cada número.
- **Offline completo**: contas, centros, títulos, rendimentos e lançamentos bancários entram na outbox e sincronizam por `change_log`; o papel `finance` participa da escrita.
- Migrations `0007_finance.sql` (schema + RLS), `0008_finance_change_feed.sql` (change feed e recuperação de linhas), `0009_cost_allocation.sql` (talhão/lote no centro de custo), `0010_carcass_yield.sql` (rendimento por categoria), `0011_bank_reconciliation.sql` (extrato e conciliação) e `0012_cost_season.sql` (safra no centro de custo).

R3 fechado: financeiro, custo por hectare, custo por arroba, conciliação OFX e margem.

## R4 — gestão

- **Painel operacional offline** (`/painel`): rebanho, área, estoque crítico, contas vencidas e última safra calculados no aparelho.
- **Alertas acionáveis**: carência ativa, estoque abaixo do mínimo, animais sem pesagem há 90 dias, contas vencidas e sincronização parada ou com erro.
- **Por fazenda**: animais, lotes, área e contagem de alertas; cada alerta leva à tela que resolve.
- **Última safra**: área, sacas e produtividade em sc/ha direto do diário de colheita.
- **Frota** (`/frota`): máquinas e implementos com horímetro, intervalo de preventiva, apontamentos de combustível/manutenção e **custo por hora**, com histórico e alerta de preventiva vencida no painel.
- **Vacinação programada** (`/sanidade`): planos por fazenda, lote ou animal, com intervalo em dias; o próximo vencimento vem do último evento sanitário com o mesmo produto no alvo e alimenta o alerta do painel.
- **Relatórios** (`/relatorios`): rebanho, estoque, financeiro, colheita, sanidade e custo por talhão com prévia, **CSV para Excel** e **impressão/PDF** gerados no aparelho.
- **Relatórios agendados**: agenda semanal ou mensal, aviso no painel e avanço automático da próxima geração ao marcar como gerado.
- Migrations `0013_fleet.sql` (frota), `0014_health_schedule.sql` (vacinação programada) e `0015_report_schedule.sql` (agenda de relatórios).

R4 fechado: painel, alertas, relatórios, frota e vacinação programada.

## R5 — comercial

- **Plano e cobrança** (`/plano`): plano atual, situação, avaliação, uso de fazendas/usuários/animais e comparação entre Avaliação, Essencial e Profissional.
- **Planos inteligentes**: preço mensal e anual, recursos por plano, economia no anual e **recomendação pelo uso atual** da organização.
- **Limites aplicados no servidor**: fazendas, usuários (incluindo convites pendentes) e animais são bloqueados ao atingir o limite do plano, com mensagem para fazer upgrade.
- **Troca de plano** pelo proprietário ou administrador, no ciclo mensal ou anual, com geração automática da fatura do período.
- **Faturas manuais**: emissão, período, vencimento, baixa como paga e histórico; gateway/recorrência entram no próximo passo.
- **Página de venda** pública (`/precos`): proposta, planos com alternância mensal/anual, recursos, FAQ e chamada para avaliação.
- **Onboarding guiado** (`/comecar`): progresso, área da fazenda, primeiro animal/talhão, convite de equipe, importação opcional e conclusão com banner no painel.
- **Admin interno** (`/admin`): visão cross-organization de contas, planos, uso, MRR estimado e faturas em aberto; acesso restrito a `is_platform_admin` e somente leitura.
- **WhatsApp**: convite com telefone opcional abre a conversa com a mensagem e o link prontos; painel compartilha os alertas do dia; página de venda tem chamada direta.
- Migrations `0016_billing.sql`, `0017_smart_billing.sql` (preço anual, recursos, recomendação, ciclo por organização e fatura), `0018_onboarding.sql` e `0019_platform_admin.sql`.

R5 funcional com cobrança manual e WhatsApp por links. O gateway de pagamento fica fora deste escopo por decisão do produto.

## R6 — integrações

- **Contábil** (`/contabil`): livro de **competência** pelo vencimento e livro **caixa** pelo pagamento, com contas sugeridas, centro de custo, fazenda, conta bancária e CSV para o contador.
- **Conferência**: débito e crédito totalizados lado a lado e indicação de “balanceado”.
- **Conciliação**: atalho para o OFX já existente no financeiro.
- **Clima** (`/clima`): previsão de 7 dias por fazenda via Open-Meteo, com cidade/UF, temperatura, vento, chuva e **cache no aparelho** para consulta offline.
- **Busca global** (`Ctrl+K`): páginas, fazendas, animais, talhões, insumos e máquinas com navegação por teclado.
- **Ações rápidas** no painel: diário, pesagem, nova conta, clima e relatórios em um toque.
- Sem dependência externa na exportação contábil: tudo é gerado no aparelho. O clima usa API pública sem chave e cache local.

Próximo: NDVI por talhão e aperfeiçoamento da conciliação contábil.

## Documentação

Comece por [`docs/README.md`](docs/README.md). Ordem recomendada: visão → arquitetura → domínio → área específica.

## Segurança

O endurecimento defensivo, os controles, o checklist de produção e os riscos
residuais estão em [`SECURITY.md`](SECURITY.md). O relatório da auditoria, com
as provas de intrusão, está em
[`docs/15-auditoria-seguranca.md`](docs/15-auditoria-seguranca.md). A varredura
mais recente de brechas, bugs e endpoints está em
[`docs/19-varredura-seguranca.md`](docs/19-varredura-seguranca.md). Resumo:

- sessão opaca com scrypt, cookie `__Host-` e rate limit no login;
- RLS por organização, fazenda e papel, com migrations aditivas `0020`–`0025`;
- `app_client` sem leitura de `password_hash` e sem alteração de
  `is_platform_admin`;
- trigger que impede admin de rebaixar `owner`;
- financeiro, custos, cobrança e equipe isolados por papel no banco e na UI;
- change feed sem `token_hash`/`password_hash`;
- CSP, HSTS e demais headers de segurança;
- CSV sem execução de fórmula e redirects sem open redirect.

Pendências de infraestrutura (documentadas, não fingidas): `FORCE ROW LEVEL
SECURITY`, separação completa entre conexão de runtime e migration, rate limit
distribuído e ciclo LGPD de exportação/exclusão.

## Time de agentes

O projeto é construído com agentes especializados definidos em `.opencode/agents/`: `arquiteto`, `produto`, `backend`, `frontend`, `offline`, `qa`, `devops` e `dominio`. Regras de convivência em [`AGENTS.md`](AGENTS.md).

## Princípios

1. Offline é o modo padrão, não um extra.
2. Evento antes de saldo.
3. Simples no campo, completo no escritório.
4. O dado do produtor é dele: exportável, auditável, sem sequestro.
5. Nada de número inventado — hipótese é hipótese.

## Licença

Proprietário. Todos os direitos reservados.
