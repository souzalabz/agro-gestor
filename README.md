# AgroGestor

Gestão de fazenda **mista** (agricultura + pecuária) para o produtor brasileiro. Web (PWA), **offline-first**, multi-tenant.

> **Status:** arquitetura do R0 concluída; implementação da fundação em andamento.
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
- Dev local com **PGlite** (Postgres em WASM), produção com Postgres gerenciado.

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
npm run db:migrate           # aplica docs/db (via runner)
npm run db:seed              # organização de demonstração
npm run dev
```

> Os comandos de banco entram junto com a implementação do R0. O SQL canônico já está em
> [`docs/db/0001_r0.sql`](docs/db/0001_r0.sql) e [`docs/db/0002_r1.sql`](docs/db/0002_r1.sql).

## Documentação

Comece por [`docs/README.md`](docs/README.md). Ordem recomendada: visão → arquitetura → domínio → área específica.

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
