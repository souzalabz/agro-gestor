# Modelo de domínio — AgroGestor

> Status: base para R0–R3 · Fonte canônica de nomes e invariantes
> Schema físico: `docs/db/0001_r0.sql` e `docs/db/0002_r1.sql`

## 1. Linguagem ubíqua

| Termo | Significado no produto | Unidade / formato |
|---|---|---|
| Organização | Conta do cliente (assinatura). Agrupa uma ou mais fazendas | — |
| Fazenda | Unidade operacional com talhões, pastos e rebanho | — |
| Talhão | Área contínua de lavoura | hectares (`area_ha`) |
| Pasto | Área de pastagem, com capacidade de suporte | hectares, UA |
| Safra | Ciclo produtivo de uma cultura em uma fazenda | data início/fim |
| Operação | Trabalho de campo (plantio, pulverização, colheita...) | evento |
| Insumo | Produto consumido na operação (semente, adubo, defensivo) | unidade do item |
| Lote | Agrupamento de animais manejado junto | cabeças |
| Animal | Indivíduo identificado por brinco/RFID | cabeça |
| Pesagem | Medida de peso em uma data | kg, kg/dia (GMD) |
| UA | Unidade animal de referência (450 kg de peso vivo) | UA |
| Arroba (@) | 15 kg de carcaça | @ |
| Saca | 60 kg de grão | sc |
| GMD | Ganho médio diário de peso | kg/dia |
| Carência | Prazo sem abate/venda após medicamento | dias |
| Movimento | Entrada, saída, ajuste ou transferência de estoque | quantidade |
| Saldo | Resultado derivado dos movimentos | quantidade |
| Centro de custo | Talhão, lote, pasto, atividade ou fazenda | — |

Vocabulário proibido na UI: "entidade", "registro", "recurso", "CRUD", "payload".

## 2. Contextos delimitados

| Contexto | Responsabilidade | Agregados principais | Releases |
|---|---|---|---|
| **Identidade & Acesso** | Conta, usuários, papéis, convites, sessão | Organization, Membership, Invitation | R0 |
| **Cadastros & Geo** | Fazenda, talhão, pasto, cultura, safra | Farm, Field, Pasture, Crop, Season | R0/R1 |
| **Pecuária** | Lote, animal, pesagem, movimentação, sanidade, reprodução | Lot, Animal, Weighing, HealthEvent | R1/R2 |
| **Agricultura** | Operações, insumos aplicados, colheita, produtividade | FieldOperation, Harvest | R1/R2 |
| **Estoque** | Item, depósito, movimento, custo médio | Item, Warehouse, StockMovement | R1 |
| **Frota** | Máquina, horímetro, manutenção preventiva | Machine, WorkOrder | R2 |
| **Financeiro** | Contas, fluxo de caixa, rateio, DRE rural | Transaction, CostCenter | R3 |
| **Sincronização** | Outbox, change feed, conflitos, dispositivos | Device, SyncConflict | R1 |
| **Relatórios** | Projeções e indicadores derivados | (read models) | R4 |

Regra de dependência: Pecuária, Agricultura, Estoque e Financeiro dependem de Cadastros; nunca o contrário. Relatórios só leem.

## 3. Agregados e invariantes

### Organization / Membership
- Toda organização tem **pelo menos um owner ativo**. Remover ou rebaixar o último owner é proibido (trigger `guard_last_owner`).
- `(org_id, user_id)` é único em membership.
- Convite pendente é único por `(org_id, email)`.
- Membership sem linhas em `membership_farm` acessa todas as fazendas; com linhas, acessa apenas aquelas.
- Papéis: `owner`, `admin`, `manager`, `agronomist`, `field_worker`, `finance`, `readonly`.

### Farm / Field / Pasture / Season
- Talhão e pasto pertencem a exatamente uma fazenda; fazenda a uma organização.
- `area_ha > 0`; soma das áreas pode exceder a área da fazenda (alerta, não bloqueio).
- Safra tem `start_date`; `end_date >= start_date`.
- Nome único por fazenda entre registros não excluídos.

### Lot / Animal / Weighing
- Animal pertence a uma fazenda e a **no máximo um lote aberto** (`lot_membership` com `ended_at is null`).
- Animal pode existir sem lote (solto) — permitido.
- Movimentação de lote encerra o vínculo anterior e abre o novo na mesma transação.
- Pesagem é **imutável**: correção é nova linha com `corrects_id`.
- GMD = (peso atual − peso anterior) ÷ dias entre pesagens. Sem pesagem anterior, GMD não existe (não é zero).
- Peso fora de 0–3.000 kg é rejeitado na borda e no banco.
- Status do animal: `active`, `sold`, `dead`, `transferred`. Saída exige `exit_date`.

### Item / Warehouse / StockMovement
- Saldo **nunca** é armazenado como verdade: é soma de movimentos (`stock_balance`).
- Movimento é imutável; correção = movimento de ajuste.
- `quantity > 0` para entrada/saída/transferência; `adjust` pode ser negativo.
- Saldo negativo é **permitido** (realidade offline: consumo lançado antes da compra) e sinalizado na UI como pendência de conferência. Bloquear no campo gera dado falso.
- Custo médio é atualizado na entrada; a saída grava o custo médio vigente no momento (`unit_cost_cents`) para preservar histórico.
- Transferência entre depósitos gera dois movimentos ligados pelo mesmo `reference_id`.

### FieldOperation / OperationInput
- Operação pertence a um talhão e, opcionalmente, a uma safra.
- `finished_at >= started_at`; `area_ha <= area do talhão` (alerta se exceder).
- Cada insumo aplicado pode gerar um movimento de estoque com `reference_type='field_operation'`.
- Apagar operação é soft delete; o movimento de estoque permanece (rastreabilidade).

### FieldNote (diário)
- Sempre tem `observed_at` e autor. Foto é anexo, não campo.
- Localização é opcional (GPS pode falhar).

### Device / Sync
- Um device pertence a um usuário e guarda `last_sync_seq`.
- `change_log` é append-only; retenção de 90 dias.
- Conflito só existe para entidades versionadas; eventos imutáveis não conflitam.

## 4. Eventos de domínio

| Evento | Origem | Consumidores |
|---|---|---|
| `organization.created` | signup | onboarding, billing (R5) |
| `membership.invited` | convite | e-mail/WhatsApp, auditoria |
| `membership.accepted` | convite aceito | auditoria, onboarding |
| `membership.role_changed` | admin | auditoria, cache de permissão |
| `farm.created` | cadastro | onboarding |
| `field.created` | cadastro | pacote offline |
| `field_operation.completed` | campo | estoque, custo, relatórios |
| `weighing.recorded` | campo | GMD, custo por arroba |
| `animal.moved` | manejo | lotação, histórico |
| `stock_movement.registered` | campo/estoque | saldo, custo médio |
| `sync.conflict_detected` | sync | fila de revisão, alerta |
| `data.exported` | LGPD | auditoria |

Implementação no R1: eventos são **linhas de negócio + change_log**; sem barramento externo. Reações (ex.: baixar estoque) são casos de uso no servidor, não consumidores assíncronos.

## 5. Regras transversais

### Dinheiro
- Sempre inteiro em centavos (`bigint`), moeda BRL no R0–R3.
- Nunca float. Formatação apenas na UI.

### Quantidades
- `numeric(18,3)` para estoque e doses; `numeric(7,2)` para peso; `numeric(10,2)` para área.
- Unidade explícita na linha (`unit`), sem conversão implícita. Conversão é caso de uso auditável.

### Tempo
- `timestamptz` em UTC. `occurred_at` = quando aconteceu no campo; `created_at` = quando chegou ao sistema. Os dois são exibidos quando diferem.
- Fuso da fazenda define o "dia" operacional e o calendário.

### Exclusão
- Soft delete (`deleted_at`) em cadastros. Eventos não são excluídos.
- Exclusão de organização (LGPD) é processo administrativo com exportação prévia e anonimização.

### Offline
- Toda escrita nasce no cliente com `id` UUIDv7 e `client_mutation_id`.
- O servidor calcula saldos e custos; o cliente nunca envia saldo.
- Conflito de cadastro é explícito (409 → `sync_conflict`), nunca "última escrita vence" silenciosa.

## 6. Modelo relacional (macro)

```
organization 1─n farm 1─n field
     │              ├─n pasture
     │              ├─n season ─n crop
     │              ├─n lot 1─n animal 1─n weighing
     │              ├─n warehouse 1─n stock_movement n─1 item
     │              └─n field_operation 1─n operation_input
     ├─n membership n─1 app_user
     ├─n invitation
     └─n audit_log

device n─1 app_user        change_log (org, seq)        sync_conflict
```

## 7. Entidades por release

| Release | Entidades |
|---|---|
| R0 | plan, app_user, session, organization, farm, membership, membership_farm, invitation, invitation_farm, audit_log, app_migration |
| R1 | field, pasture, crop, season, lot, animal, lot_membership, weighing, item_category, item, warehouse, stock_movement, field_operation, operation_input, field_note, attachment, device, change_log, sync_conflict, idempotency_key |
| R2 | harvest, reproduction_event, pregnancy_check, health_event, treatment, machine, meter_reading, maintenance_plan, work_order, fuel_log, supplier, purchase |
| R3 | account, transaction, category, cost_center, cost_allocation, budget |
| R5 | subscription, invoice, usage_counter |

## 8. Conversões de referência

| De | Para | Fator |
|---|---|---|
| Saca de grão | kg | × 60 |
| Arroba de carcaça | kg | × 15 |
| UA | kg de peso vivo | 450 |
| Rendimento de carcaça (bovino) | % do peso vivo | 50–56% (varia por categoria) |
| kg/ha | sc/ha | ÷ 60 |
| Litros de calda | L/ha | conforme bula/receituário |

Conversões de rendimento e dosagem são **parâmetros**, nunca constantes no código.

## 9. Perguntas de domínio abertas

1. Pecuária de leite entra no mesmo modelo de "lote" ou exige animal individual + produção diária?
2. Controle de carência será por animal, por lote ou por aplicação?
3. Rateio de custo entre agricultura e pecuária: por área, por UA, por receita ou manual?
4. O produtor aceita saldo negativo sinalizado ou prefere bloqueio com "lançamento pendente"?
5. Como tratar arrendamento (custo fixo por hectare) no custo/ha?
6. Qual o nível mínimo de rastreabilidade exigido pelo comprador de gado do cliente âncora?
