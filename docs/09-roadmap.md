# Roadmap — AgroGestor

> Status: vivo · Estratégia: fatias verticais com critério de saída verificável
> Esforço em **semanas de um dev sênior** (ordem de grandeza), não em datas.

## 1. Princípios de sequenciamento

1. **Nenhum release termina sem uso real.** Se ninguém usou, não avançamos.
2. **Offline antes de amplitude.** Sync é fundação, não polimento.
3. **Dinheiro depois do dado confiável.** Financeiro (R3) só faz sentido se operação (R1/R2) estiver sendo registrada.
4. **Cobrar cedo.** R5 pode começar como fatura manual antes do Stripe.
5. **Cada release é reversível.** Feature flag por organização para módulos novos.

## 2. Visão geral

| Release | Tema | Escopo central | Esforço | Depende de |
|---|---|---|---|---|
| R0 | Fundação | Auth, organização, fazenda, equipe, RLS, auditoria, design system | 4–6 sem | — |
| R1 | Núcleo offline | Cadastros, pacote offline, apontamento, pesagem, diário, sync | 8–10 sem | R0 |
| R2 | Operação completa | Agricultura, pecuária (sanidade/reprodução), estoque | 8–10 sem | R1 |
| R3 | Financeiro | Contas, caixa, centro de custo, custo/ha e custo/@ | 6–8 sem | R2 |
| R4 | Gestão | Dashboards, relatórios, alertas, frota | 5–7 sem | R3 |
| R5 | SaaS comercial | Planos, billing, onboarding self-service, admin | 4–6 sem | R0–R1 |
| R6 | Integrações | Clima, satélite, contábil, WhatsApp | 5–8 sem | R4 |
| R7 | Escala | API pública, nativo opcional, marketplace | contínuo | R5 |

## 3. R0 — Fundação (em andamento)

**Objetivo:** uma organização real consegue criar conta, cadastrar fazenda, convidar equipe e ter garantia de isolamento.

Entregas:
- Schema R0 com RLS, auditoria e change feed preparado.
- Autenticação por sessão opaca (cadastro, login, logout, sessão persistente).
- Organização com plano/status, fazenda, membros e convites com link.
- Papéis e escopo por fazenda (`membership_farm`).
- Painel inicial com checklist de ativação e atividade recente.
- Design system mínimo (botões, inputs, cards, badges, tabelas, estados vazios).
- Testes de RLS no CI (isolamento entre organizações, papéis, último owner).
- Documentação operacional (migrate, seed, demo).

Critérios de saída:
1. Usuário A não enxerga nenhum dado de B (teste automatizado).
2. Owner convida, convidado aceita e passa a ver apenas as fazendas permitidas.
3. Remover o último owner é bloqueado pelo banco.
4. Auditoria registra criação de organização, fazenda, convite e mudança de papel.
5. `npm run build`, `npm run lint` e `npm test` verdes.

## 4. R1 — Núcleo offline

**Objetivo:** o vaqueiro e o tratorista registram no campo sem sinal e nada se perde.

Entregas:
- PWA instalável + service worker + banco local (Dexie).
- Pacote offline por fazenda (talhões, pastos, culturas, safras, lotes, animais, itens, depósitos, equipe).
- Outbox com UUIDv7, `client_mutation_id`, retry/backoff, envio em lote.
- Sync: push idempotente, pull por `change_log` + `device.last_sync_seq`, tela de status.
- Apontamento de operação, pesagem, movimentação de lote, diário com foto/geo.
- Consumo de estoque por movimento (sem saldo no cliente).
- Fila de conflito para cadastros versionados.
- Testes de caos: modo avião, sync interrompido, dois dispositivos, relógio errado.

Critérios de saída:
1. 2 fazendas usam por 14 dias sem perda de dado reportada.
2. Nenhuma operação registrada offline é perdida em 100 execuções de caos.
3. Conflito de edição de cadastro aparece para revisão, não sobrescreve.
4. Sync completo de uma fazenda de 500 animais em < 30 s em 4G.
5. App abre e navega em < 2 s com rede desligada.

## 5. R2 — Operação completa

> **Entregue:** sanidade (`/sanidade`), reprodução (`/reproducao`), colheita (`/colheita`), estoque avançado (`/estoque`) e importação CSV (`/importar`), todos offline.

- Agricultura: plantio, tratos, colheita, produtividade sc/ha, custo por talhão.
- Pecuária: sanidade com carência, reprodução (cio, IATF, diagnóstico, parto), mortalidade, rotação de pasto.
- Estoque: entradas, saídas, transferências, inventário, custo médio, validade e mínimo.
- Importação de planilhas (talhões, animais, estoque) como onboarding.

Saída: fechar uma safra e um lote com custo e resultado.

## 6. R3 — Financeiro

> **Entregue:** financeiro base (`/financeiro`), fluxo de caixa, custo por hectare e por arroba (`/custos`), conciliação OFX (`/financeiro/conciliacao`) e margem por safra/lote/atividade (`/margem`). Tudo offline e com origem de cada número.

- Contas a pagar/receber, categorias, centros de custo, rateio.
- Fluxo de caixa realizado e projetado, importação OFX.
- Custo/ha, custo/@, margem por safra, lote e atividade.
- Papel `finance` ganha escrita; contador entra como `readonly`.

Saída: produtor confere o custo do mês com o contador sem retrabalho.

## 7. R4 — Gestão

> **Entregue:** painel operacional offline (`/painel`), alertas de carência, estoque, pesagem, contas, máquina e vacinação; relatórios CSV/PDF (`/relatorios`); agenda de relatórios; frota (`/frota`); vacinação programada (`/sanidade`); custos e margem por safra/lote/atividade.

- Dashboards por fazenda e por atividade.
- Relatórios exportáveis (PDF/Excel) e agendados.
- Alertas: vacinação, carência, estoque mínimo, manutenção, sincronização parada.
- Frota: horímetro, plano preventivo, ordem de serviço, combustível, custo/hora.

Saída: decisão semanal com dado confiável, sem planilha paralela.

Saída: dono acessa semanalmente para decidir, não só para conferir.

## 8. R5 — SaaS comercial

> **Entregue (cobrança manual):** planos e cobrança (`/plano`), página de venda (`/precos`), onboarding guiado (`/comecar`), admin interno (`/admin`) e **WhatsApp** para convite, alertas e contato de venda. O gateway de pagamento fica explicitamente fora deste escopo.

- Signup self-service, trial de 14 dias, limites por plano.
- Stripe (assinatura, inadimplência, upgrade/downgrade), fatura e recibo.
- Onboarding guiado com importação de planilha e vídeos curtos.
- Painel administrativo interno (contas, uso, suporte).
- Canal WhatsApp para convite e lembrete.

Saída: primeiro cliente pagante sem intervenção manual.

## 9. R6 — Integrações

> **Em andamento:** exportação contábil (`/contabil`), clima por fazenda (`/clima`), busca global (`Ctrl+K`) e ações rápidas no painel entregues. Faltam NDVI e aperfeiçoamento da conciliação contábil.

- Clima (previsão e histórico) por fazenda.
- Índice de vegetação (NDVI) por talhão.
- Exportação contábil e conciliação.
- WhatsApp bidirecional para apontamentos simples.
- Balança e RFID (leitura por hardware) — avaliar demanda antes.

## 10. R7 — Escala

- API pública com chaves por organização.
- App nativo se PWA tiver bloqueio comprovado (push iOS, background sync).
- Marketplace de serviços (agrônomo, contador) — apenas se houver tração.
- Multi-idioma (espanhol) se expandir para outros países.

## 11. Portões de decisão

| Portão | Quando | Decisão |
|---|---|---|
| G1 | fim do R0 | Seguir para R1 ou reforçar fundação? |
| G2 | 14 dias de R1 em campo | Sync é confiável o suficiente para escalar? |
| G3 | fim do R2 | Preço e plano fazem sentido? Cobrar já? |
| G4 | fim do R3 | O número de custo é confiável? Contador valida? |
| G5 | fim do R5 | Crescimento orgânico ou precisa de vendas? |

## 12. O que pode escorregar (e é aceitável)

- Relatórios sofisticados (R4) → versão simples com exportação.
- Satélite (R6) → somente clima no primeiro corte.
- App nativo (R7) → adiar enquanto PWA atender.
- Múltiplos planos (R5) → começar com um plano e fatura manual.

## 13. O que **não** pode escorregar

- Isolamento entre organizações.
- Integridade do sync (perda de dado).
- Auditoria de mudança de papel e acesso.
- Backup e restore testado.
- Usabilidade de campo (2 toques, offline).
