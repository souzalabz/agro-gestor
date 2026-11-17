# AgroGestor — Visão de produto

> Status: vivo · Fase: arquitetura (R0) · Público: fundador, agentes de produto e engenharia
> Produto: SaaS web (PWA) de gestão de fazenda **mista** (agricultura + pecuária), **offline-first**, para o produtor brasileiro.

## 1. Problema

O produtor médio controla a fazenda com caderno, planilhas soltas e WhatsApp. As consequências são previsíveis:

- **Custo real desconhecido** por talhão, safra, lote ou arroba.
- **Estoque fantasma**: insumo que sumiu, vencido ou comprado em duplicidade.
- **Sanidade sem rastreio**: vacina aplicada sem registro confiável, carência ignorada.
- **Decisão no escuro**: sem histórico confiável de produtividade, GMD, lotação e margem.
- **Sistemas existentes não são usados no campo**: exigem internet, são desktop, têm formulários longos e vocabulário de ERP.

O concorrente real não é outro software: é a planilha e o caderno. Vencer significa **ser mais rápido e mais confiável do que anotar no papel**.

## 2. Proposta de valor

> "Registre no campo em 2 toques, mesmo sem sinal. O custo por hectare e por arroba aparece sozinho."

Três pilares:

1. **Offline de verdade** — o app abre, grava e fecha sem rede. Sincronizar é consequência, não pré-requisito.
2. **Misto por natureza** — grão e gado na mesma conta, com custo compartilhado (ex.: pastagem reformada, máquina, mão de obra).
3. **Simples no campo, completo no escritório** — mesma base de dados, duas experiências.

## 3. Cliente ideal (ICP)

| Dimensão | Alvo |
|---|---|
| Perfil | Fazenda mista, gestão familiar profissionalizada |
| Área | 200 a 3.000 ha |
| Operação | Grãos (soja/milho) + pecuária de corte (ciclo completo ou recria/engorda) |
| Equipe | 5 a 40 pessoas, com gerente e ao menos um operador de campo |
| Dor atual | Planilhas desconectadas, custo por atividade irrelevante ou inexistente |
| Maturidade digital | Usa WhatsApp e Excel; não usa ERP agro completo |
| Disposição | Paga por organização/fazenda, não por assento individual |

**Anti-ICP (por enquanto):** latifúndio com ERP consolidado, agricultura 100% irrigada de precisão, pequena produção de subsistência, operação fora do Brasil.

## 4. Personas

| Persona | Objetivo no produto | Frequência | Restrição crítica |
|---|---|---|---|
| **Dono / proprietário** | Saber custo e margem por safra, lote e atividade | Semanal | Pouco tempo, quer número, não formulário |
| **Gerente de fazenda** | Coordenar operação, estoque e equipe | Diária | Precisa confiar no dado e cobrar pendências |
| **Agrônomo** | Planejar e registrar operações por talhão | Diária (safra) | Trabalha em vários talhões e fazendas |
| **Vaqueiro** | Registrar pesagem, sanidade e movimentação | Diária | Luva, sol, uma mão, pressa |
| **Tratorista / operador** | Apontar operação, insumo e horímetro | Diária | Celular antigo, sinal instável |
| **Financeiro** | Fechar contas, conciliar, pagar | Semanal | Precisa do custo por centro de custo |
| **Contador externo** | Importar dados para contabilidade | Mensal | Acesso somente leitura |

## 5. Jobs to be done

- "Quando aplico defensivo no talhão 7, quero registrar produto, dose e área para saber o custo e o histórico daquele talhão."
- "Quando peso um lote, quero saber o GMD desde a última pesagem sem fazer conta."
- "Quando um animal recebe vermífugo, quero saber a data de liberação para venda."
- "Quando o mês fecha, quero saber quanto custou cada saca e cada arroba."
- "Quando o sócio pergunta, quero mostrar o resultado por atividade em uma tela."

## 6. Diferenciais defensáveis

1. **Motor de sincronização próprio** com resolução de conflito auditável (não é "PWA com cache").
2. **Modelo de custo unificado** agrícola + pecuário desde o início (rateio por talhão, lote e pasto).
3. **Onboarding por importação de planilha** — migrar o histórico do produtor é a barreira de entrada.
4. **Canal WhatsApp** para lembretes, convites e suporte.

## 7. Escopo por release (resumo)

| Release | Entrega central | Critério de saída |
|---|---|---|
| **R0** | Fundação: auth, organização, fazendas, equipe, RLS, auditoria | 1 fazenda piloto consegue criar conta e convidar equipe com dados isolados |
| **R1** | Núcleo offline: cadastros, pacote offline, apontamento, pesagem, diário | 2 fazendas usando no dia a dia sem perder dado |
| **R2** | Operação completa: agricultura, pecuária, estoque | Fechamento de safra e de lote possível |
| **R3** | Financeiro e custo | Produtor confia no custo/ha e custo/@ |
| **R4** | Gestão: dashboards, relatórios, frota | Dono usa semanalmente por decisão |
| **R5** | SaaS comercial: planos, billing, onboarding self-service | Primeiro cliente pagante |
| **R6** | Integrações: clima, satélite, contábil, WhatsApp | Redução mensurável de digitação |
| **R7** | Escala e API pública | Crescimento sem suporte linear |

Detalhe em `09-roadmap.md` e `10-backlog-r0-r1.md`.

## 8. Não objetivos (v1)

- Contabilidade fiscal completa ou emissão de nota fiscal.
- Marketplace de insumos ou crédito rural.
- Agricultura de precisão (mapa de aplicação variável, telemetria de máquina).
- App nativo iOS/Android (PWA primeiro; nativo só se houver bloqueio técnico comprovado).
- Multi-idioma. Operação apenas em pt-BR e Brasil.

## 9. Modelo de negócio (hipóteses a validar)

| Plano | Alvo | Limites (hipótese) | Preço (hipótese) |
|---|---|---|---|
| Trial | Avaliação | 1 fazenda, 3 usuários, 14 dias | R$ 0 |
| Essencial | Fazenda única | 1 fazenda, 5 usuários, pecuária **ou** agricultura | R$ 149–249/mês |
| Profissional | Fazenda mista | 3 fazendas, 15 usuários, todos os módulos | R$ 399–699/mês |
| Enterprise | Grupo | Fazendas ilimitadas, SSO, API | sob consulta |

Cobrança por **organização/fazenda**, não por usuário — reduz atrito para colocar o vaqueiro no sistema. Validar elasticidade com 5 design partners antes de fechar tabela.

## 10. Métricas

**North Star:** operações de campo registradas por semana por fazenda ativa (proxy de confiança no dado).

| Categoria | Métrica | Meta inicial |
|---|---|---|
| Ativação | Conta criada → 1ª operação registrada | 60% em 7 dias |
| Uso | Fazendas com ≥ 3 dias ativos/semana | 50% dos trials |
| Confiança | Sincronizações com erro não resolvido | < 0,5% |
| Valor | Fazendas com custo/ha ou custo/@ preenchido | 70% após 90 dias |
| Retenção | Churn mensal de assinatura | < 3% |
| Suporte | Tempo médio de primeira resposta (WhatsApp) | < 2 h úteis |

## 11. Riscos de produto

| Risco | Mitigação |
|---|---|
| Escopo misto dilui o MVP | Cliente âncora com operação mista pequena; um módulo "âncora" por release |
| Adoção no campo falha | Testes semanais com vaqueiro real; 2 toques por tarefa; treino no curral |
| Offline gera perda de dado | Outbox + idempotência + tela de conflito; testes de caos desde o R1 |
| Produtor não confia no custo | Transparência da origem do número; conciliação e ajuste manual auditável |
| Preço errado | 3 faixas testadas com design partners antes do R5 |
| Dependência de um único canal (web) | PWA instalável + WhatsApp para lembretes |

## 12. Decisões abertas

1. Nome definitivo e identidade visual (nome de trabalho: AgroGestor).
2. Preço e unidade de cobrança (fazenda × hectares × módulo).
3. Papel do contador como usuário pago ou cortesia.
4. Programa de design partners: quantos, por quanto tempo, com que contrapartida.
