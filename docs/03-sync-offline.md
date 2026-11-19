# Motor de sincronização — AgroGestor R1

> Status: especificação do R1 · Autoridade: este documento + ADRs 0002 (offline-first) e 0004 (IDs no cliente)
> Pré-requisitos: `01-arquitetura.md` §7, `02-dominio.md` §3 (Device/Sync) e §5 (Offline)
> Regra do produto: **a fazenda não tem sinal, o app precisa funcionar mesmo assim.**

> **Implementado até agora (R1 parcial):** pacote de bootstrap inicial, pull por `change_log` com cursor `seq`, push idempotente de `animal`, `lot`, `animal_move`, `item`, `warehouse`, `stock_movement`, `stock_transfer`, `stock_count`, `field`, `field_operation`, `weighing`, `field_note`, `animal_update`, `health_event`, `reproduction_event`, `harvest`, `finance_account`, `cost_center`, `finance_entry`, `finance_settle`, `carcass_yield`, `bank_transaction`, `bank_match`, `bank_ignore`, `machine`, `machine_log`, `health_schedule`, `health_schedule_archive`, `report_schedule`, `report_schedule_run` e `report_schedule_archive`, conflito de edição com revisão humana, RLS aplicada no sync, service worker de shell, página offline, espelho local (Dexie) de todos os cadastros operacionais, outbox persistente com sincronização automática, GMD, saldo de estoque, carência, produtividade e financeiro locais.
> **Ainda falta:** 5 cenários de caos dependentes de navegador/retenção de cursor (ver `14-caos.md`). A especificação abaixo continua sendo o alvo.

## 1. Objetivos e não-objetivos

### 1.1 Objetivos

| # | Objetivo | Verificação |
|---|---|---|
| O1 | Gravar qualquer operação de campo sem rede em < 100 ms | teste de latência local; modo avião |
| O2 | Zero perda de mutação confirmada ao usuário | 100 execuções de caos sem perda (§12) |
| O3 | Sync convergente e idempotente sob retry | reenvio do mesmo lote não duplica linha |
| O4 | Conflito explícito e auditável, nunca "última escrita vence" | 409 → linha em `sync_conflict` |
| O5 | Estado de sync legível por vaqueiro/tratorista | badge + tela de pendências em linguagem de campo |
| O6 | Pacote da fazenda utilizável offline após 4G em < 30 s | 500 animais (§9) |
| O7 | 1 a 40 dispositivos por organização, sem coordenação entre eles | §11 |

### 1.2 Não-objetivos (R1)

- Edição colaborativa em tempo real (sem CRDT, sem merge de texto).
- Sync parcial por talhão/lote: o escopo offline é a **fazenda**.
- Resolução automática de conflito de conteúdo em cadastros — sempre humano (§7).
- Sync entre organizações: `org_id` é fronteira dura.
- Background sync confiável em iOS: o R1 assume sync com o app aberto (§14); sem compressão além de gzip HTTP e de imagem (§10); saldo no cliente (nunca).

## 2. Modelo local (Dexie / IndexedDB)

**Biblioteca:** Dexie, já decidida em `01-arquitetura.md` §3. Motivo objetivo: transação multi-tabela com rollback (gravar entidade + outbox atomicamente), índices compostos (`[farm_id+deleted_at]`, `[state+next_attempt_at]`) e `liveQuery` para a UI reagir ao outbox. Fica atrás de `lib/offline/db.ts`; trocar de biblioteca não pode tocar regra de negócio.

### 2.1 Tabelas espelhadas (R1)

| Store local | Origem | Índices |
|---|---|---|
| `farms` | `farm` | `id, org_id` |
| `fields` / `pastures` | `field` / `pasture` | `id, farm_id, [farm_id+deleted_at]` |
| `seasons` / `crops` | `season` / `crop` | `id, farm_id` |
| `lots` | `lot` | `id, farm_id, status` |
| `animals` | `animal` | `id, farm_id, lot_id, ear_tag, [farm_id+status]` |
| `lot_memberships` | `lot_membership` | `id, animal_id, [lot_id+ended_at]` |
| `items` / `warehouses` | `item` / `warehouse` | `id, farm_id, category_id, name` |
| `weighings` | `weighing` | `id, animal_id, [animal_id+measured_at], client_mutation_id` |
| `stock_movements` | `stock_movement` | `id, farm_id, item_id, [item_id+occurred_at]` |
| `field_operations` | `field_operation` | `id, field_id, [field_id+started_at]` |
| `field_notes` | `field_note` | `id, farm_id, observed_at` |
| `members` | `membership` + `app_user` | `id, user_id, role` |

Operacionais (não espelhadas): `outbox`, `sync_meta`, `conflicts`, `attachments`, `bootstrap_manifest`.

### 2.2 Estado por linha

Toda linha espelhada carrega os campos de controle:

```ts
interface SyncMeta {
  _state: "clean" | "dirty" | "pending" | "conflict";
  _row_version: number | null;         // versão conhecida do servidor
  _pending_mutation_id: string | null; // mutação dona da linha
  _deleted_at: string | null;          // tombstone vindo do pull
  _updated_at: number;                 // ms, relógio do servidor quando aplicado
}
```

| Estado | Significado | Saída |
|---|---|---|
| `clean` | igual ao servidor | ao editar → `dirty` |
| `dirty` | alterado, sem item de outbox (transação em aberto) | commit local → `pending` |
| `pending` | item de outbox ativo | `applied` → `clean`; conflito → `conflict` |
| `conflict` | servidor recusou por versão/permissão | humano resolve → `clean` ou `pending` |

`dirty` só existe dentro da transação IndexedDB que grava o `outbox`; se o app morrer no meio, o rollback evita linha órfã.

### 2.3 Expurgo e armazenamento

- `navigator.storage.persist()` na primeira entrada; se negado, aviso único.
- Orçamento: **50 MB** de espelhos + **200 MB** de fotos não enviadas, medido por `navigator.storage.estimate()` a cada sync.
- Expurgo automático acima de 80% do orçamento, nesta ordem: (1) fotos com upload confirmado; (2) linhas `clean` de eventos com mais de 180 dias; (3) `outbox` com `state = 'sent'` há mais de 7 dias; (4) conflitos resolvidos há mais de 30 dias (o canônico é o `sync_conflict` do servidor).
- **Nunca** expurgar: item não enviado, linha `pending`/`conflict`, foto não enviada, `sync_meta`.
- Tombstone local (`_deleted_at`) permanece até o pull confirmar `seq` posterior (mínimo 90 dias). Sem espaço: bloqueia anexo com mensagem clara e mantém gravação de texto — texto sempre cabe.

## 3. Outbox

### 3.1 Campos

| Campo | Tipo | Nota |
|---|---|---|
| `client_mutation_id` | uuidv7 (PK) | gerado no cliente; **é** a chave de idempotência |
| `tx_id` | uuidv7 | agrupa mutações de uma transação lógica |
| `seq_local` | integer autoincrement | ordem FIFO de envio |
| `org_id`, `farm_id` | uuid | escopo; `farm_id` nulo em mutação de organização |
| `entity`, `entity_id` | text, uuidv7 | `weighing`, `animal`, `stock_movement`… |
| `op` | text | `create` \| `update` \| `delete` |
| `base_version` | integer \| null | `row_version` conhecido; `null` em create |
| `payload` | object | campos do fato, **nunca** saldo |
| `occurred_at` / `client_clock` | ISO 8601 UTC / com offset | quando aconteceu no campo; relógio do device só para diagnóstico |
| `state` / `attempts` | text / integer | `pending`→`sending`→`sent`/`conflict`/`rejected`→`dead` |
| `next_attempt_at` / `last_error_code` | epoch ms / text | backoff e motivo |
| `depends_on` | uuid[] | entidades que precisam existir antes |
| `bytes` | integer | tamanho serializado, para montar lote |

### 3.2 Exemplo real

```json
{
  "client_mutation_id": "0192f3b0-7c1e-7b3a-9a10-2b7d4f0e9c11",
  "tx_id": "0192f3b0-7c1e-7b3a-9a10-2b7d4f0e9c10", "seq_local": 812,
  "org_id": "0192ab11-0d2f-7000-9a10-5c1e2d3f4a55",
  "farm_id": "0192ab12-3e40-7c11-b002-77a1c9d0e221",
  "entity": "weighing", "entity_id": "0192f3b0-8a02-7d44-b7c1-9e0a1b2c3d4e",
  "op": "create", "base_version": null,
  "occurred_at": "2026-03-11T12:58:03.000Z", "client_clock": "2026-03-11T09:58:03.000-03:00",
  "payload": { "animal_id": "0192ab90-1c33-7f02-8a55-3b2c1d0e9f77",
               "weight_kg": 412.5, "measured_at": "2026-03-11T12:58:03.000Z" },
  "state": "pending", "attempts": 0, "next_attempt_at": 1773233883000, "last_error_code": null,
  "depends_on": ["0192ab90-1c33-7f02-8a55-3b2c1d0e9f77"], "bytes": 398
}
```

### 3.3 Ordenação e agrupamento

1. **Fila global:** `seq_local` crescente. Sem repriorização no R1 — previsibilidade vale mais que esperteza.
2. **Por entidade:** mutações da mesma `entity_id` são serializadas (`update` nunca passa na frente do `create`). `base_version` adiantado gera `OUT_OF_ORDER`; o cliente reenvia na ordem.
3. **Por transação lógica:** itens do mesmo `tx_id` vão no mesmo lote quando cabem (senão o lote fecha antes do `tx_id`). O servidor aplica o grupo em transação única; `conflict`/`rejected` no grupo marca os demais como `tx_blocked` e o usuário revisa o conjunto (ex.: transferência que gera dois movimentos).
4. **`depends_on`:** dependência ainda `pending` → item `deferred` no lote, volta para a fila sem contar tentativa.

## 4. Contrato de PUSH

`POST /api/v1/sync/push` · `Content-Type: application/json` · `Content-Encoding: gzip`
Cabeçalhos: `X-Device-Id` (obrigatório), `X-Client-Version`, `X-Sync-Protocol: 1`.

### 4.1 Requisição

```json
{
  "device_id": "0192c001-1111-7000-8000-0000000000aa",
  "protocol": 1, "client_version": "1.4.2", "batch_seq": 812,
  "sent_at": "2026-03-11T13:02:41.512Z",
  "mutations": [
    { "client_mutation_id": "0192f3b0-7c1e-7b3a-9a10-2b7d4f0e9c11",
      "tx_id": "0192f3b0-7c1e-7b3a-9a10-2b7d4f0e9c10",
      "entity": "weighing", "entity_id": "0192f3b0-8a02-7d44-b7c1-9e0a1b2c3d4e",
      "op": "create", "base_version": null, "occurred_at": "2026-03-11T12:58:03.000Z",
      "payload": { "animal_id": "0192ab90-1c33-7f02-8a55-3b2c1d0e9f77", "weight_kg": 412.5,
                   "measured_at": "2026-03-11T12:58:03.000Z" } },
    { "client_mutation_id": "0192f3b1-2d90-7a11-9c33-8f7e6d5c4b3a",
      "tx_id": "0192f3b1-2d90-7a11-9c33-8f7e6d5c4b3a",
      "entity": "field", "entity_id": "0192ab13-55aa-7d00-b111-2a3b4c5d6e7f",
      "op": "update", "base_version": 3, "occurred_at": "2026-03-11T12:59:10.000Z",
      "payload": { "name": "Talhão 7 - Norte", "area_ha": 84.5 } }
  ]
}
```

### 4.2 Resposta por item

`207 Multi-Status`. Status por mutação: `applied` \| `duplicate` \| `conflict` \| `rejected`.

```json
{
  "protocol": 1, "server_time": "2026-03-11T13:02:42.003Z", "batch_seq": 812,
  "summary": { "received": 2, "applied": 1, "duplicate": 0, "conflict": 1, "rejected": 0 },
  "results": [
    { "client_mutation_id": "0192f3b0-7c1e-7b3a-9a10-2b7d4f0e9c11", "status": "applied",
      "entity": "weighing", "entity_id": "0192f3b0-8a02-7d44-b7c1-9e0a1b2c3d4e",
      "seq": 40213, "row_version": 1, "occurred_at": "2026-03-11T12:58:03.000Z" },
    { "client_mutation_id": "0192f3b1-2d90-7a11-9c33-8f7e6d5c4b3a", "status": "conflict",
      "entity": "field", "entity_id": "0192ab13-55aa-7d00-b111-2a3b4c5d6e7f",
      "code": "ROW_VERSION_MISMATCH", "base_version": 3, "current_row_version": 5,
      "conflict_id": "0192f3c0-0000-7000-8000-00000000c001",
      "server_payload": { "name": "Talhão 7", "area_ha": 84.5, "row_version": 5,
                          "updated_at": "2026-03-11T12:20:00Z" } }
  ]
}
```

`duplicate` devolve o `result` original (mesmo `seq`, mesmo `row_version`), sem reaplicar. `rejected` traz `code` + `field_errors[]` (Zod) e **não** cria `change_log`.

### 4.3 Limites e erros

| Limite | Valor | Resposta |
|---|---|---|
| Mutações por lote | 50 | 413 `BATCH_TOO_LARGE` |
| Corpo descomprimido | 512 KB | 413 `PAYLOAD_TOO_LARGE` |
| Payload de 1 mutação | 64 KB (foto vai por outro canal) | 422 `MUTATION_TOO_LARGE` |

Erros **fatais** (abortam o lote, sem retry cego):

| HTTP | code | Ação do cliente |
|---|---|---|
| 401 | `SESSION_EXPIRED` | pausa a fila, pede login, preserva outbox |
| 403 | `ORG_ACCESS_REVOKED` / `FARM_ACCESS_REVOKED` | pausa itens daquela fazenda, gera conflito de permissão (§7) |
| 409 | `ORG_MISMATCH` | device pertence a outra org → força troca de contexto |
| 410 | `CLIENT_TOO_OLD` | bloqueia sync, exige atualização do PWA |
| 429 | `RATE_LIMITED` | respeita `Retry-After` |
| 5xx | — | retry com backoff (§4.4) |

Erros **por item** nunca abortam o lote: um `conflict` não impede os outros 49.

### 4.4 Retry

`min(30 s × 2^attempts, 30 min)` × `(0,5 + random())`; teto de 12 tentativas → `dead`, visível na tela de pendências com envio manual. `dead` nunca é descartado silenciosamente.

## 5. Contrato de PULL

`GET /api/v1/sync/pull?since=<seq>&limit=500&farm_id=<uuid?>`

### 5.1 Cursor

- `seq` é `bigint` monotônico **por organização** (`change_log` tem `(org_id, seq)` único).
- O último `seq` aplicado vive em `sync_meta` e em `device.last_sync_seq`; é confirmado só **depois** do commit local da página, nunca antes.
- `limit` padrão/máximo 500. `has_more: true` → nova chamada com `to_seq` como `since`. `since` ausente = 0 → primeira sincronização.

### 5.2 Resposta

```json
{
  "protocol": 1, "from_seq": 40200, "to_seq": 40213, "has_more": false, "full_resync": false,
  "min_retained_seq": 38010, "server_time": "2026-03-11T13:03:10.004Z",
  "changes": [
    { "seq": 40211, "entity": "animal", "entity_id": "0192ab90-1c33-7f02-8a55-3b2c1d0e9f77",
      "farm_id": "0192ab12-3e40-7c11-b002-77a1c9d0e221", "op": "upsert", "row_version": 3,
      "deleted_at": null,
      "payload": { "ear_tag": "BR-4471", "category": "novilha", "status": "active",
                   "lot_id": "0192ab80-0000-7000-8000-000000000012" } },
    { "seq": 40212, "entity": "lot", "entity_id": "0192ab80-0000-7000-8000-000000000077",
      "farm_id": "0192ab12-3e40-7c11-b002-77a1c9d0e221", "op": "delete", "row_version": 6,
      "deleted_at": "2026-03-10T18:20:00Z", "payload": null },
    { "seq": 40213, "entity": "weighing", "entity_id": "0192f3b0-8a02-7d44-b7c1-9e0a1b2c3d4e",
      "farm_id": "0192ab12-3e40-7c11-b002-77a1c9d0e221", "op": "upsert", "row_version": 1,
      "deleted_at": null,
      "payload": { "animal_id": "0192ab90-1c33-7f02-8a55-3b2c1d0e9f77",
                   "weight_kg": 412.5, "measured_at": "2026-03-11T12:58:03.000Z" } }
  ]
}
```

Regras de aplicação no cliente:
1. `op = "delete"` **é** o tombstone: marca `_deleted_at`, sem apagar o id (evita ressurreição por mutação atrasada).
2. Se houver item de outbox para a mesma `entity_id` com `base_version < change.row_version`, marcar como `conflict` (`REMOTE_AHEAD`) **antes** de aplicar.
3. `entity` desconhecida no espelho local é ignorada e o `seq` avança; nunca trava a fila.
4. `farm_id` filtra payload, não autorização: as policies de RLS continuam valendo.

### 5.3 Janela expirada → full resync

`change_log` guarda 90 dias. Se `since < min_retained_seq`, a resposta é `410 Gone`:

```json
{ "protocol": 1, "error": "CURSOR_EXPIRED", "min_retained_seq": 38010, "full_resync_required": true }
```

Fluxo: cliente entra em `full_resync`, mantém o outbox **intacto**, limpa os espelhos, baixa o pacote (§9) + `pull?since=min_retained_seq` e só então volta a `synced`. Itens locais não enviados seguem válidos: têm `client_mutation_id` e entram depois.

## 6. Idempotência

Chave: `(org_id, client_mutation_id)`, PK composta de `idempotency_key`.

| Coluna | Uso |
|---|---|
| `org_id`, `key` | PK; `key` = `client_mutation_id` da mutação |
| `endpoint` | rota que originou a mutação (`sync.push`) |
| `request_hash` | SHA-256 do payload canônico; detecta reuso indevido |
| `status_code` | código HTTP da primeira resposta |
| `response` | JSON exato da primeira resposta (item) |
| `created_at`, `expires_at` | retenção de 7 dias |

A unicidade `(org_id, client_mutation_id)` **na própria entidade** (pesagem, movimento, operação) é o backstop para filas offline muito antigas, quando a chave de idempotência já expirou.

**Retry após timeout de resposta** (o caso comum em 3G rural):

```
cliente                      servidor
   |-- push [m1..m50] ---------->|  aplica m1..m50, grava idempotency_key, commit,
   |                             |  MORRE antes de responder
   |   (timeout 20 s)            |
   |-- push [m1..m50] ---------->|  encontra chave por (org, client_mutation_id)
   |<-- 207, tudo "duplicate" ---|  devolve result gravado; não reaplica
```

Sem a tabela, o reenvio criaria pesagem duplicada — inaceitável, porque pesagem duplicada distorce GMD e arroba. Colisão com `request_hash` diferente → `409 IDEMPOTENCY_KEY_REUSED` (bug do cliente). A chave é gravada **na mesma transação** da aplicação do fato: antes criaria chave órfã, depois duplicaria em falha.

## 7. Classificação e resolução de conflitos

| Situação | Detecção | Automático? | Resultado |
|---|---|---|---|
| Evento imutável repetido (pesagem, movimento, apontamento) | `idempotency_key` / `UNIQUE (org_id, entity_id)` | Sim | `duplicate`, sem nova linha |
| Evento com mesmo conteúdo e id diferente | `(animal_id, measured_at)` único no dia | Sim | `rejected` `DUPLICATE_EVENT`; cliente marca `clean` |
| Cadastro com `base_version` ≠ `row_version` | `UPDATE ... WHERE row_version = $base` afeta 0 linhas | Não | `conflict` `ROW_VERSION_MISMATCH` → `sync_conflict` |
| Cadastro excluído em outro device | update em linha com `deleted_at` | Não | `conflict` `ENTITY_DELETED`; humano restaura ou descarta edição |
| Permissão revogada durante o sync | RLS nega / `membership` inativo | Não (sem perda) | `conflict` `PERMISSION_REVOKED`; item retido, não `rejected` |
| Fazenda fora do escopo do usuário | `membership_farm` alterado | Não | `conflict` `FARM_SCOPE_REVOKED`; espelho expurgado após exportar pendentes |
| Mesmo `(farm_id, ear_tag)` em dois devices | `UNIQUE` no servidor | Não | `conflict` `UNIQUE_VIOLATION` com `server_payload`; humano faz merge |
| Relógio errado (`occurred_at` > 24 h no futuro ou < 5 anos atrás) | validação de plausibilidade | Sim + aviso | `applied` com `clock_suspect: true`; UI pede confirmação |
| Dois devices editam campos diferentes | `base_version` divergente | Não | conflito **por campo**; tela de revisão mostra diff |
| Item de `tx_id` bloqueado | par do grupo falhou | Sim | `tx_blocked`; grupo inteiro para revisão |

Evento imutável **nunca** conflita (só deduplica); cadastro **nunca** é sobrescrito automaticamente. Cada linha de `sync_conflict` guarda `client_payload` e `server_payload` completos, `device_id`, `base_version`, `server_version` e emite `sync.conflict_detected`.

## 8. Máquina de estados

### 8.1 Item de outbox

```
                   grava local (transação atômica)
                              |
                              v
                        +-----------+  retry (backoff + jitter)
              +-------->|  pending  |<------------------------+
              |         +-----------+                         |
   corrige    |               | monta lote                    |
              |               v                               |
   +-----------+         +-----------+   erro retryável        |
   | rejected  |<--------|  sending  |-------------------------+
   +-----------+ rejeita +-----------+                         |
                            |      |                            |
                     applied|      |conflict                    |
                            v      v                            |
                      +--------+  +------------+                |
                      |  sent  |  |  conflict  |----------------+
                      +--------+  +------------+  humano resolve
                            ^            |         (descartar → sent)
                            +------------+ reaplica após resolver

   12 tentativas: sending --> [dead] --> (envio manual) --> pending
```

### 8.2 Estado global na UI

```
  +-------------+   primeiros dados   +----------------+
  |  s/ dados   |--------------------->|  sincronizando |
  +-------------+                      +----------------+
                                             |
         fila vazia e pull concluído        | erro fatal / offline
                     +-----------------------+-------------------+
                     v                       v                   v
              +-------------+        +----------------+   +--------------+
              |  100% ok    |        |   pendências   |   |   offline    |
              | (última: h) |        | (n itens, %)   |   | (fila n)     |
              +-------------+        +----------------+   +--------------+
                     ^                       |                   |
                     |   resolve conflitos   |                   | rede volta
                     +-----------------------+-------------------+
```

Vocabulário na tela (sem "payload", "entidade", "sync"): **"Tudo salvo"**, **"3 registros esperando sinal"**, **"Precisa da sua decisão"**, **"Última atualização: hoje 14:32"**. O status fica no topo do app shell, visível em toda tela.

## 9. Bootstrap offline — "pacote da fazenda"

### 9.1 Conteúdo

| Item | Volume típico | Tamanho |
|---|---|---|
| Fazenda, talhões, pastos, safras, culturas | 1 + 50 + 40 + 5 + 8 | ~70 KB |
| Lotes e membros de lote | 30 + 500 | ~120 KB |
| Animais (brinco, categoria, status, último peso) | 500 | ~125 KB |
| Itens, categorias, depósitos | 300 + 20 + 10 | ~100 KB |
| Equipe (nome, papel, escopo de fazenda) | 40 | ~12 KB |
| Últimas 200 pesagens/movimentos | 200 | ~60 KB |
| **Total (JSON gzip)** | | **~600 KB; ≤ 5 MB descomprimido** |

Fotos não entram no pacote. `bootstrap_manifest` guarda `farm_id`, `manifest_version`, `schema_version`, `last_seq`, `built_at`, `counts`, `checksum`.

### 9.2 Primeira sincronização

```
1. login → escolhe org → escolhe fazenda
2. GET /api/v1/sync/bootstrap?farm_id&manifest_version=0
3. grava espelhos em UMA transação Dexie
4. sync_meta.last_sync_seq = manifest.last_seq  → banner "Pronto para usar sem sinal"
5. pull incremental a partir de last_seq
```

Progresso por etapa (não por byte), com "continuar depois": o pacote é re-baixável e idempotente.

### 9.3 Invalidação e atualização

- `manifest_version` = hash de `max(updated_at)` das tabelas de cadastro da fazenda; mudou → baixa só as entidades cujo `manifest.entities[x].version` mudou.
- Cadastro alterado no servidor chega por pull normal; o pacote é **ponto de partida**, nunca a verdade contínua.
- Bootstrap forçado quando: cursor expirado (§5.3), troca de fazenda ativa, mudança de papel que altera escopo, `schema_version` diferente do cliente.
- Falha no meio do download: nada é aplicado (transação única) e o estado anterior continua utilizável.

## 10. Anexos e fotos

- **Compressão no cliente:** maior lado **1600 px**, JPEG **q=0,72**, alvo 250–400 KB; HEIC → JPEG antes. Sem isso, foto de 4–6 MB inviabiliza 4G rural. Remover EXIF de localização salvo consentimento (LGPD); manter `captured_at` e orientação.
- **Fluxo:** blob no Dexie (`attachments`) + item `attachment.upload_requested` **na mesma transação** da entidade dona → UI mostra thumbnail local imediatamente.
- **Upload em background:** `POST /api/attachments/presign` devolve URL assinada (R2) por 15 min; `PUT` direto. Acima de 5 MB (raro após compressão): multipart de 5 MB com retomada por `parts_etag`; abaixo, retry simples.
- **Vínculo com entidade ainda não sincronizada:** o anexo referencia `entity_id` (UUIDv7 já conhecido) e só entra na fila após a mutação da entidade ser `applied`. Entidade `rejected` → anexo `orphan`, visível na tela de pendências, nunca apagado.
- **Política de falha:** 3 tentativas com backoff; depois `failed_retryable`, novo ciclo com rede + bateria > 20%; após 6 falhas → `needs_attention` ("1 foto não enviada"). Foto nunca bloqueia o texto: filas independentes.
- **Expurgo:** blob local apagado 24 h após `uploaded_at` confirmado; hooks de `beforeunload` não são confiáveis, então a limpeza roda no próximo boot.

## 11. Multi-dispositivo e multi-usuário

- **Dois devices, mesma fazenda:** cada um tem `last_sync_seq` próprio. Eventos convergem por `seq`; cadastros por `row_version` com conflito explícito. Nenhum device "trava" a fazenda.
- **Dois usuários no mesmo device (turno):** a fila guarda `actor_user_id` por item. Ao trocar de usuário, itens anteriores seguem na fila com a identidade de quem os criou (servidor audita `created_by`); sem permissão na fazenda, ficam `paused_permission`.
- **Troca de organização:** `POST /api/session/switch-org` limpa `last_sync_seq`, desativa (não apaga) os espelhos em namespace `org:<id>` e carrega o pacote da nova org. Outbox anterior é preservado e retomado ao voltar. O servidor valida `device.org_id` no push.
- **Permissão alterada durante o sync:** o pull traz a mudança de `membership` e o app vira somente leitura na hora. Itens já enfileirados → `PERMISSION_REVOKED` (retidos, não aplicados), com aviso "seu acesso mudou; 2 registros aguardam o gerente".
- **Mesmo `client_mutation_id` em dois devices:** improvável (UUIDv7) e ainda assim protegido pela PK `(org_id, client_mutation_id)`.

## 12. Matriz de testes de caos

| # | Cenário | Injeção | Resultado esperado | Automação |
|---|---|---|---|---|
| C01 | Modo avião ao gravar | `context.setOffline(true)` | grava < 100 ms; item `pending`; UI "esperando sinal" | Playwright + rota bloqueada |
| C02 | Sync interrompido no push | abortar request após 1 s | nada duplicado; `last_sync_seq` não avança; retry aplica o resto | proxy que corta conexão |
| C03 | Timeout após commit | servidor aplica e não responde | reenvio → todos `duplicate`; 1 linha no banco | integração com hook |
| C04 | Push repetido 5× | reenviar o mesmo lote | 1 linha; 5 respostas idênticas | teste de API |
| C05 | Dois devices, mesma pesagem | 2 browsers, mesmo animal/hora | 1 `applied`, 1 `rejected DUPLICATE_EVENT` | 2 contextos Playwright |
| C06 | Dois devices no mesmo cadastro | ambos `base_version=3` | 1 `applied`, 1 `conflict` + `sync_conflict` | 2 contextos |
| C07 | Relógio 3 dias adiantado | `page.clock` | `applied` com `clock_suspect`; ordem pelo `created_at` do servidor | `page.clock.setFixedTime` |
| C08 | Troca de fuso no meio do dia | alterar TZ (BRT→UTC) | "dia operacional" não muda; nada no dia errado | contexto com `timezoneId` |
| C09 | Fechar aba com fila cheia | `page.close()` com 20 pendentes | reabrir mantém 20; envio retoma | Playwright + IndexedDB |
| C10 | Recarregar durante pull | reload no meio da paginação | cursor do último lote commitado; sem buraco | reload programado |
| C11 | Storage cheio | preencher quota | texto continua; foto bloqueada com aviso | `storage.estimate` mockado |
| C12 | Permissão revogada no sync | remover `membership` no meio | `PERMISSION_REVOKED`; item retido, não aplicado | SQL no meio do teste |
| C13 | Fazenda fora do escopo | apagar `membership_farm` | espelho expurgado após exportar pendentes; sem vazamento | API + RLS |
| C14 | Troca de org com fila | 5 pendentes em A, ir para B | fila A preservada e pausada; B limpa | 2 memberships |
| C15 | Cursor expirado (90 dias) | `since` antigo | 410 → full resync; outbox intacto | fixture de `change_log` |
| C16 | Dois usuários no mesmo device | troca de login com fila | autoria preservada; permissão reavaliada | 2 sessões |
| C17 | 5xx persistente | servidor em 500 | backoff cresce; 12 tentativas → `dead` visível | mock de 500 |
| C18 | Servidor reinicia no meio do lote | matar processo | transação atômica: tudo ou nada | integração |
| C19 | Dois tabs do mesmo device | 2 abas | leader election por `BroadcastChannel`; só 1 envia | 2 páginas, mesmo contexto |
| C20 | Migration de schema local | Dexie v1 aberto por código v2 | upgrade transacional; outbox antigo ainda envia | fixture de DB |

Cobertura mínima de CI a cada PR: C01–C06, C09–C11, C14–C16, C18, C19; o resto em nightly.

## 13. Métricas e alertas

| Métrica | Tipo | Alerta |
|---|---|---|
| `sync_outbox_size` | gauge por device | > 200 itens por 2 h |
| `sync_outbox_oldest_age_seconds` | gauge | > 24 h → alerta; > 72 h → contato com o cliente |
| `sync_push_duration_ms` | histogram | p95 > 1500 ms |
| `sync_conflict_rate` | conflicts / mutações | > 0,5% por org/dia |
| `sync_failures_total{code}` | counter | qualquer `IDEMPOTENCY_KEY_REUSED` > 0 |
| `sync_full_resync_total` | counter | > 1 por device/mês |
| `sync_item_dead_total` | counter | > 0 → investigar no mesmo dia |
| `attachment_upload_failure_rate` | ratio | > 5% |
| `device_last_seen_lag` | gauge | device ativo sem sync há > 7 dias |

Sentry para exceções com `client_mutation_id` no escopo; painel por organização (fila, idade, conflitos abertos) para suporte. Nunca logar payload com PII — só `entity`, `entity_id`, `code` e tamanhos.

## 14. Decisões abertas e riscos

### 14.1 Decisões abertas

1. **Background Sync API:** o R1 assume app aberto. `SyncManager` no Chrome melhora a experiência, mas iOS não suporta — vale a complexidade condicional? (ADR pendente.)
2. **Merge por campo na UI:** diff completo ou escolha campo a campo? Começar com "manter meu" / "manter do sistema" e testar com gerente real.
3. **Transação do push:** por lote (simples, garante `tx_id`) ou por item (menos contenção)? Proposta: por `tx_id`, não por lote.
4. **Retenção de `idempotency_key`:** 180 dias é estimativa; calibrar com volume real de `change_log`.
5. **Expurgo de foto local:** apagar 24 h após upload ou manter como cache de leitura offline? Trade-off entre armazenamento e UX no curral.
6. **`device` por aba ou por instalação?** Falta o identificador estável (cookie + `localStorage` + fallback).

### 14.2 Riscos

| Risco | Impacto | Mitigação |
|---|---|---|
| Sync subestimado (é o produto, não infra) | perda de dado, churn | caos no CI desde o R1; portão G2 |
| Relógio errado corrompe ordenação | GMD e histórico errados | `occurred_at` é dado, `created_at` do servidor é ordem; plausibilidade |
| iOS suspende o PWA e mata fila em memória | mutação perdida | outbox sempre em IndexedDB; flush em `visibilitychange` |
| Explosão de conflitos em equipe grande | fila de revisão inutilizável | eventos imutáveis por padrão; cadastro editado por poucos papéis |
| Full resync frequente | consumo de dados e tempo | aviso "faz 80 dias sem sincronizar"; bootstrap incremental |
| Divergência PGlite × Postgres (`seq`, transações) | bug só em produção | CI roda sync contra Postgres real |
| Vazamento por pull mal filtrado | incidente LGPD | pull usa a mesma RLS; teste de isolamento em `tests/sync` |
