# ADR 0001 — Postgres com RLS como isolamento multi-tenant

- **Status:** aceito
- **Data:** 2026-11-17
- **Decisores:** arquitetura, backend

## Contexto
O produto é SaaS multi-tenant com dados sensíveis (produção, financeiro, pessoal). O time é pequeno e não pode manter uma camada de autorização frágil apenas na aplicação. Vazamento entre organizações é risco existencial.

## Decisão
Usar **PostgreSQL** com **Row Level Security** em todas as tabelas de tenant, complementado por RBAC na aplicação. A conexão do app roda como `app_client` (sem privilégio de owner) e define `app.user_id` por transação; sem esse contexto, o acesso é negado.

## Alternativas consideradas
1. **Schema por tenant** — isolamento forte, mas migrações e conexões multiplicam; ruim para milhares de tenants.
2. **Banco por tenant** — custo operacional e backup inviáveis no início.
3. **Apenas autorização na aplicação** — simples, mas um `where` esquecido vaza dados.
4. **Postgres + RLS** — isolamento no banco, um schema só, testável.

## Consequências
**Positivas:** defesa em profundidade; testes de isolamento objetivos; menos código de filtro na aplicação; auditoria central.
**Negativas:** políticas precisam de disciplina e testes; `SECURITY DEFINER` exige cuidado; conexão com role errada anula a proteção; overhead pequeno por consulta.

## Como reverter
Manter RLS e adicionar filtro explícito na aplicação é trivial. Remover RLS exigiria auditoria completa de todos os acessos — considerado inviável.
