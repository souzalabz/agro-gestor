# AGENTS.md — instruções do projeto AgroGestor

SaaS de gestão de **fazenda mista** (agricultura + pecuária), multi-tenant, **offline-first**, em português do Brasil.

## Fonte de verdade

Antes de qualquer tarefa, leia:

1. `docs/00-visao-produto.md`
2. `docs/01-arquitetura.md`
3. `docs/02-dominio.md`
4. Documento específico da sua área (`03` offline, `04` segurança, `05` UX, `06` API, `07` QA, `08` DevOps)
5. ADRs em `docs/adr/`

Se o código divergir da documentação, **o código está errado** — exceto se houver ADR novo justificando.

## Regras invioláveis

1. **Nunca exclua arquivos importantes.** Prefira criar/editar. Exclusão só com pedido explícito do usuário e confirmação.
2. **Nunca remova dados, tabelas, colunas ou policies existentes.** Evolua com migrations aditivas (expand/contract).
3. Toda tabela de tenant tem `org_id`, `row_version` (quando mutável) e **RLS habilitada com policy testada**.
4. A aplicação **nunca** conecta como owner das tabelas. Use `app_client` + `set local app.user_id`.
5. Toda mutação originada no offline carrega `client_mutation_id` e é idempotente.
6. Dinheiro em centavos (`bigint`); quantidades em `numeric`; **nunca float**.
7. Nenhum segredo no repositório. `.env.example` só com nomes de variáveis.
8. Textos de interface em pt-BR, linguagem do campo (consulte `docs/glossario.md`).
9. Teste de RLS é obrigatório para qualquer mudança em schema ou policy.
10. Não use `any` sem justificativa registrada em comentário.

## Stack

| Camada | Tecnologia |
|---|---|
| App | Next.js 15 (App Router) + React 19 + TypeScript |
| Estilo | Tailwind CSS v4 + componentes próprios |
| Banco | PostgreSQL 15+ (PGlite no dev/CI) |
| ORM | Drizzle ORM |
| Auth | Sessão opaca em cookie httpOnly + scrypt |
| Testes | node:test/tsx + PGlite (RLS) · Playwright (E2E, R2+) |

## Comandos

```bash
npm run dev        # desenvolvimento
npm run build      # build de produção
npm run lint       # ESLint
npm run test       # testes (quando implementados)
npm run db:migrate # aplica migrations pendentes
npm run db:seed    # dados de demonstração
```

> Status atual: **arquitetura pronta, implementação do R0 iniciando**. Comandos de banco serão adicionados junto com `db/`.

## Estrutura-alvo

```
app/            rotas e server actions
components/     UI (server-first)
lib/            auth, sessão, RBAC, validação
server/         casos de uso
db/             schema, cliente, migrations, seed
docs/           arquitetura, ADRs, SQL canônico
tests/          RLS, domínio, sync
```

## Definição de pronto

- Critérios de aceite demonstrados.
- Testes automatizados (feliz + erro).
- RLS verificada se tocar dado de tenant.
- Offline funcional se for tela de campo.
- Funciona em 360 px, teclado e leitor de tela.
- Auditoria registrada se alterar dado sensível.
- Documentação/ADR atualizado.
- `lint` e `build` verdes.

## Time de agentes

| Agente | Papel | Pode editar |
|---|---|---|
| `arquiteto` | ADRs, limites, revisão de decisão | `docs/**` |
| `produto` | visão, backlog, histórias, critérios | `docs/**` |
| `backend` | schema, RLS, API, auth, sync server | código + `docs/db/**` |
| `frontend` | Next.js, design system, telas | código + `docs/**` |
| `offline` | PWA, Dexie, outbox, conflitos | código + `docs/**` |
| `qa` | testes de RLS, E2E, LGPD, acessibilidade | `tests/**` + `docs/**` |
| `devops` | CI/CD, ambientes, observabilidade, custos | infra + `docs/**` |
| `dominio` | vocabulário, normas, indicadores | `docs/**` |

Regra de ouro: **um agente, um escopo**. Nenhum agente altera arquivo de outro sem que o pai (agente principal) coordene.

## Decisões já fechadas (não reabrir sem ADR)

- Postgres + RLS como isolamento (ADR 0001).
- PWA offline-first, sem app nativo no início (ADR 0002).
- Organização → fazenda com escopo opcional por fazenda (ADR 0003).
- UUIDv7 no cliente + idempotência (ADR 0004).
- Eventos append-only, saldos derivados (ADR 0005).
- Sessão opaca própria no R0 (ADR 0006).
- Geo em JSONB no R1 (ADR 0007).
