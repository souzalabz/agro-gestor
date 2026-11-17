# Decisões abertas — AgroGestor

> Consolidação das perguntas que ainda dependem do fundador. Cada item tem recomendação para não travar o time.
> Regra: se a decisão não muda o que será construído nesta semana, ela pode esperar.

## 1. Bloqueiam o R1 (sync e campo)

| # | Pergunta | Opções | Recomendação | Se adiar |
|---|---|---|---|---|
| D1 | Como o app baixa o pacote offline? | cookie de sessão / token de device | **Token de device** (longa duração, revogável, separado da sessão) | Bootstrap depende de sessão curta e quebra em campo |
| D2 | Conflito de cadastro: merge por campo ou escolha binária? | campo a campo / "meu" × "do sistema" | **Binário no R1**, campo a campo no R2 | UI de conflito mais simples, mas resolve menos casos |
| D3 | Quanto tempo a fila offline pode ficar sem sincronizar? | 7 / 30 / 90 dias | **30 dias** com aviso a partir de 7 | Retenção de `change_log` e idempotência ficam indefinidas |
| D4 | Onde ficam as fotos? | R2 / S3 / disco local no início | **Cloudflare R2** | Sem upload em background no R1 |
| D5 | Relógio do device errado: aceitar ou bloquear? | aceitar com aviso / rejeitar | **Aceitar com `clock_suspect`** e ordenar por `created_at` do servidor | GMD e histórico podem sair errados |
| D6 | Saldo de estoque negativo | bloquear / permitir com alerta | **Permitir com alerta** (realidade offline) | Campo lança dado falso ou para de usar |

## 2. Bloqueiam o R2 (operação)

| # | Pergunta | Opções | Recomendação |
|---|---|---|---|
| D7 | Leite entra no R2? | sim / só corte | **Só corte no R2**; leite no R4 se houver demanda |
| D8 | Carência é por animal, lote ou aplicação? | animal / lote / aplicação | **Aplicação com vínculo ao animal**, agregando por lote na UI |
| D9 | Rateio de custo entre agricultura e pecuária | área / UA / receita / manual | **Manual com sugestão por área e UA** |
| D10 | Arrendamento entra no custo/ha? | sim / não | **Sim**, como custo fixo por talhão |
| D11 | Importação de planilha: quais formatos? | CSV / XLSX / ambos | **XLSX + CSV**, com mapeamento de colunas |

## 3. Comerciais (R5)

| # | Pergunta | Opções | Recomendação |
|---|---|---|---|
| D12 | Unidade de cobrança | por fazenda / hectare / usuário / módulo | **Por fazenda + faixa de hectares**; usuários ilimitados |
| D13 | Preço inicial | R$149 / R$249 / R$399 | **R$399/mês** (R$4.788/ano) para mista até 1.000 ha; R$699 acima. Referência: upCampo cobra a partir de R$15 mil/ano e o mercado tem espaço entre R$5 mil e R$15 mil/ano (`pesquisa-mercado.md` §6). Validar com 5 design partners |
| D14 | Duração do trial | 7 / 14 / 30 dias | **14 dias** com onboarding assistido |
| D15 | Trial exige cartão? | sim / não | **Não**; cartão só na conversão |
| D16 | Contador paga? | sim / cortesia / não tem acesso | **Cortesia read-only** por 12 meses |
| D17 | Canal de suporte oficial | WhatsApp / e-mail / app | **WhatsApp** com registro no produto |

## 4. Técnicas sem urgência

| # | Pergunta | Recomendação | Quando revisar |
|---|---|---|---|
| D18 | PostGIS | Adiar; GeoJSON atende o R1 (ADR 0007) | R2, se houver consulta espacial |
| D19 | Provedor de auth externo | Manter sessão própria (ADR 0006) | Antes de SSO/enterprise |
| D20 | MFA | Só para owner/admin | R3 |
| D21 | Recuperação de senha | E-mail transacional | R1 |
| D22 | App nativo | Só com bloqueio técnico comprovado | R7 |
| D23 | Fila de jobs | pg-boss | R2 |
| D24 | OpenAPI | Gerar de Zod | R2 |
| D25 | Feature flag por organização | Tabela simples `org_feature` | R1 |

## 5. Já decidido (não reabrir sem ADR)

- Postgres + RLS; PWA offline-first; organização → fazenda; UUIDv7 no cliente; eventos append-only; sessão opaca; GeoJSON.
- Vocabulário: talhão, pasto, lote, safra, pesagem, movimento. Nunca "entidade/registro".
- Offline é o modo padrão; tela de campo = 2 toques.

## 6. O que o fundador precisa fazer nas próximas 2 semanas

1. Escolher **3 design partners** (fazenda mista, 200–1.500 ha, com gerente).
2. Validar o **preço D13** e a **unidade D12** com eles.
3. Decidir **D1** e **D2** antes do início do R1 (bloqueiam arquitetura).
4. Confirmar o **nome do produto** e iniciar identidade visual.
5. Indicar um **contador parceiro** para validar custo/ha e custo/@ no R3.
