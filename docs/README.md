# Documentação — AgroGestor

Fonte de verdade do produto. Leia nesta ordem antes de decidir ou implementar qualquer coisa.

| # | Documento | Conteúdo | Status |
|---|---|---|---|
| — | `00-visao-produto.md` | Problema, ICP, personas, JTBD, métricas, modelo de negócio | ✅ |
| — | `01-arquitetura.md` | Contexto, containers, stack, multi-tenancy, camadas, ambientes | ✅ |
| — | `02-dominio.md` | Contextos, agregados, invariantes, eventos, entidades por release | ✅ |
| — | `03-sync-offline.md` | Protocolo de sync, outbox, conflitos, bootstrap, testes de caos | ✅ |
| — | `04-seguranca-lgpd.md` | Modelo de ameaças, RLS, LGPD, auditoria, resposta a incidente | ✅ |
| — | `05-ux-design-system.md` | Tokens, componentes, fluxos, acessibilidade, offline na UI | ✅ |
| — | `06-api.md` | Contratos REST/sync, erros, idempotência, limites | ✅ |
| — | `07-qa.md` | Pirâmide de testes, matriz RLS, E2E, gates de CI | ✅ |
| — | `08-devops.md` | Ambientes, CI/CD, migrações, observabilidade, custos, runbooks | ✅ |
| — | `09-roadmap.md` | R0–R7, critérios de saída, portões de decisão | ✅ |
| — | `10-backlog-r0-r1.md` | Épicos e histórias do R0/R1 com critérios de aceite | ✅ |
| — | `11-backlog-r2-r4.md` | Épicos e histórias de agricultura, pecuária, financeiro e gestão | ✅ |
| — | `12-plano-implementacao-r0.md` | Ordem de execução, arquivos, aceite e riscos do R0 | ✅ |
| — | `13-decisoes-abertas.md` | Perguntas pendentes, recomendações e prazos | ✅ |
| — | `14-caos.md` | Matriz dos 20 cenários de caos e cobertura automatizada | ✅ |
| — | `15-auditoria-seguranca.md` | Auditoria defensiva, correções e riscos residuais | ✅ |
| — | `16-postgres-vps.md` | Migração do PGlite para PostgreSQL na VPS, cutover e backup | ✅ |
| — | `17-vercel-github.md` | GitHub, deploy na Vercel e conexão segura ao Postgres | ✅ |
| — | `18-supabase.md` | Supabase como Postgres gerenciado, pooler e Vercel | ✅ |
| — | `19-varredura-seguranca.md` | Varredura de brechas, bugs e endpoints (28/11/2026) | ✅ |
| — | `glossario.md` | Vocabulário do campo (fonte para UI) | ✅ |
| — | `pesquisa-mercado.md` | Concorrentes, preços, canais, oportunidades | ✅ |
| — | `adr/` | Decisões arquiteturais registradas | ✅ |
| — | [`../SECURITY.md`](../SECURITY.md) | Controles, checklist de produção e riscos residuais | ✅ |
| — | `db/0001_r0.sql` | Migration canônica do R0 (schema + RLS + auditoria) | ✅ |
| — | `db/0019_platform_admin.sql` | Admin interno por usuário de plataforma (R5) | ✅ |
| — | `db/0025_change_log_secrets.sql` | Segredos fora do change feed (endurecimento) | ✅ |
| — | `db/0024_change_log_team_roles.sql` | Equipe fora do change feed por papel (endurecimento) | ✅ |
| — | `db/0023_billing_read_roles.sql` | Faturas restritas a owner/admin (endurecimento) | ✅ |
| — | `db/0022_rls_hardening.sql` | Colunas de `app_user` e RLS por papel (endurecimento) | ✅ |
| — | `db/0021_owner_role_guard.sql` | Trigger de proteção do papel de owner (endurecimento) | ✅ |
| — | `db/0020_app_user_column_grants.sql` | `app_client` só atualiza nome/telefone (endurecimento) | ✅ |
| — | `db/0018_onboarding.sql` | Conclusão do onboarding guiado (R5) | ✅ |
| — | `db/0017_smart_billing.sql` | Preço anual, recursos e recomendação de planos (R5) | ✅ |
| — | `db/0016_billing.sql` | Faturas manuais da assinatura e RLS (R5) | ✅ |
| — | `db/0015_report_schedule.sql` | Agenda de relatórios semanais/mensais (R4) | ✅ |
| — | `db/0014_health_schedule.sql` | Vacinação programada por fazenda/lote/animal (R4) | ✅ |
| — | `db/0013_fleet.sql` | Frota: máquinas, horímetro e manutenção (R4) | ✅ |
| — | `db/0012_cost_season.sql` | Safra no centro de custo para margem (R3) | ✅ |
| — | `db/0011_bank_reconciliation.sql` | Extrato bancário e conciliação OFX (R3) | ✅ |
| — | `db/0010_carcass_yield.sql` | Rendimento de carcaça por categoria (R3) | ✅ |
| — | `db/0009_cost_allocation.sql` | Talhão/lote no centro de custo e escopo de fazenda (R3) | ✅ |
| — | `db/0008_finance_change_feed.sql` | Change feed de contas e centros de custo (R3) | ✅ |
| — | `db/0007_finance.sql` | Financeiro: contas, centros de custo e títulos (R3) | ✅ |
| — | `db/0006_harvest.sql` | Colheita e produtividade (R2) | ✅ |
| — | `db/0005_reproduction.sql` | Reprodução: cio, IATF, diagnóstico, parto (R2) | ✅ |
| — | `db/0004_health.sql` | Sanidade com carência (R2) | ✅ |
| — | `db/0003_sync_scope.sql` | Escopo de fazenda no change feed (correção de segurança) | ✅ |
| — | `db/0002_r1.sql` | Migration canônica do R1 (núcleo offline) | ✅ |

## Convenções

1. **Documento não é código.** Decisão nova = ADR novo; não reescreva ADR aceito.
2. **Status:** ✅ pronto · 🚧 em escrita · ⏳ planejado.
3. **Idioma:** português do Brasil, técnico e direto.
4. **Rastreabilidade:** toda história referencia release; todo release referencia critério de saída.
5. **Nada de dado inventado.** Número sem fonte é marcado como hipótese.
6. **Nunca exclua documento.** Marque como obsoleto e aponte o substituto.

## Ordem de leitura por papel

- **Produto:** 00 → 09 → 10 → glossário → pesquisa de mercado
- **Backend:** 01 → 02 → 06 → db/ → 04 → 07
- **Frontend:** 05 → 00 → 02 → glossário → 10
- **Offline:** 03 → 01 → ADR 0002/0004/0005 → 07
- **QA/Segurança:** 04 → 07 → db/ → 03
- **DevOps:** 08 → 01 → 04
