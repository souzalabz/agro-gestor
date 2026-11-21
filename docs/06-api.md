# Contratos de API — AgroGestor

> Status: R0/R1 · Estilo: server actions para a UI + REST para sync e futura API pública
> Autoridade de sync: `docs/03-sync-offline.md`

## 1. Princípios

1. **UI usa server actions.** Não existe API pública para tudo; só o que precisa ser chamado fora do React (sync, webhooks, futura API).
2. **REST para o motor de sync**, versionado, com payload previsível e resposta por item.
3. **Autenticação por cookie de sessão** (httpOnly, `sameSite=lax`). Endpoints de sync também aceitam `Authorization: Bearer <token de dispositivo>` no R2.
4. **Nenhuma resposta retorna dado de outra organização.** O RLS é a última barreira, não a única.
5. **Erro é contrato**: código estável, mensagem em pt-BR para o usuário, detalhe técnico fora da resposta.
6. **Toda mutação é idempotente** quando vem do offline (`client_mutation_id`).

## 2. Versionamento e formato

- Base: `/api/v1/...`
- `Content-Type: application/json; charset=utf-8`
- Datas em ISO 8601 UTC (`2026-03-14T11:32:00Z`).
- Dinheiro em centavos (`integer`). Quantidades como string decimal (`"12.500"`) para evitar erro de float.
- IDs são UUID em string.
- Campos desconhecidos em requisição são ignorados; campos obrigatórios ausentes geram `400`.

## 3. Erros

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Seu perfil não permite alterar a equipe.",
    "details": [{ "field": "role", "issue": "invalid_role" }],
    "request_id": "req_01J..."
  }
}
```

| HTTP | code | Quando |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Payload inválido (Zod) |
| 401 | `UNAUTHENTICATED` | Sem sessão válida |
| 403 | `FORBIDDEN` | Papel sem permissão |
| 404 | `NOT_FOUND` | Recurso inexistente **ou** fora do escopo do usuário |
| 409 | `VERSION_CONFLICT` | `row_version` divergente |
| 409 | `ALREADY_EXISTS` | Unicidade violada |
| 422 | `RULE_VIOLATION` | Invariante de domínio (ex.: último owner) |
| 429 | `RATE_LIMITED` | Limite de requisições |
| 500 | `INTERNAL` | Falha inesperada (nunca expõe stack) |
| 503 | `MAINTENANCE` | Migração ou incidente |

Regra: **404 em vez de 403** para recurso de outro tenant, evitando enumeração.

## 4. Autenticação

| Ação | Mecanismo | Rota |
|---|---|---|
| Cadastro | server action | `/cadastro` |
| Login | server action | `/login` |
| Logout | server action | `POST` interno |
| Aceite de convite | server action | `/convite/[token]` |
| Sessão | cookie `ag_session` (`__Host-ag_session` em produção) | — |

- Token opaco de 32 bytes; banco guarda SHA-256.
- Expiração absoluta: 30 dias; inatividade: 14 dias (renovação a cada uso).
- CSRF: `sameSite=lax` + verificação de `Origin` em mutações sensíveis; server actions já exigem mesma origem.
- Limite de login: 10 tentativas por e-mail + IP por 15 min (R1).

## 5. Permissões por recurso (R0)

| Recurso | owner | admin | manager | agronomist | field_worker | finance | readonly |
|---|---|---|---|---|---|---|---|
| Organização (editar) | ✅ | ✅ | — | — | — | — | — |
| Fazenda (criar/editar) | ✅ | ✅ | — | — | — | — | — |
| Membro (convidar/alterar) | ✅ | ✅ | — | — | — | — | — |
| Auditoria (ler) | ✅ | ✅ | — | — | — | — | — |
| Dados da fazenda (ler) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Próprio perfil (editar) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

A aplicação retorna mensagem amigável; o banco nega de qualquer forma.

## 6. Sync (R1) — resumo

### `POST /api/v1/sync/push`

```json
{
  "device_id": "0195f3a2-...",
  "mutations": [
    {
      "client_mutation_id": "0195f3a3-...",
      "entity": "weighing",
      "op": "insert",
      "base_version": null,
      "payload": { "id": "0195f3a4-...", "animal_id": "...", "weight_kg": "412.50", "measured_at": "2026-03-14T09:10:00Z" }
    }
  ]
}
```

Resposta `207 Multi-Status`:

```json
{
  "results": [
    { "client_mutation_id": "0195f3a3-...", "status": "applied", "id": "0195f3a4-...", "row_version": 1 },
    { "client_mutation_id": "...", "status": "duplicate", "id": "..." },
    { "client_mutation_id": "...", "status": "conflict", "server": { "...": "..." } },
    { "client_mutation_id": "...", "status": "rejected", "code": "FORBIDDEN" }
  ],
  "server_seq": 91231
}
```

Regras: lote máximo 50 mutações ou 512 KB; ordem preservada por entidade; falha de um item não aborta o lote (exceto `UNAUTHENTICATED`).

O campo `org_id` é opcional; quando ausente, o servidor usa a organização ativa da sessão.

### `GET /api/v1/sync/pull?since=0&limit=500&farm_id=...`

```json
{
  "changes": [
    { "seq": 91230, "table": "animal", "op": "U", "id": "...", "row": { "...": "..." }, "updated_at": "..." }
  ],
  "next_seq": 91231,
  "has_more": false,
  "server_time": "2026-03-14T11:32:00Z"
}
```

- `since=0` = full resync.
- Cursor expirado (> 90 dias) retorna `410 GONE` → cliente zera e faz full resync.
- Filtro por fazenda respeita `membership_farm`.

### `GET /api/v1/sync/bootstrap`

Pacote inicial de sincronização, implementado no R1:

- devolve cadastros completos (fazendas, talhões, pastos, lotes, animais, insumos, depósitos);
- devolve os eventos recentes de pesagem, estoque, operação e diário (limite de 2.000 por tabela);
- devolve `last_seq` lido **antes** dos dados e `complete`.

Se `complete` for `false` (eventos truncados), o cliente reinicia o cursor em 0 e deixa o pull incremental reaplicar tudo de forma idempotente. O pacote respeita o RLS do usuário (fazendas e membros com escopo recebem apenas o que podem ver).

## 7. Endpoints administrativos (internos)

| Método | Rota | Uso |
|---|---|---|
| GET | `/api/v1/health` | Liveness/readiness (sem auth, sem dado) |
| GET | `/api/v1/weather?city=...&state=...` | Previsão de 7 dias por cidade (sessão; cache 30 min) |
| GET | `/api/v1/me` | Sessão atual, organizações, papel (R1) |
| POST | `/api/v1/invitations/:id/rotate` | Gerar novo link de convite (owner/admin) |

## 8. Limites e desempenho

| Recurso | Limite |
|---|---|
| Push | 50 mutações / 512 KB por requisição |
| Pull | 500 registros / 1 MB por página |
| API geral por usuário | 120 req/min |
| Login | 10 tentativas / 15 min |
| Upload de anexo | 10 MB por arquivo (comprimido no cliente) |

## 9. Convenções de payload por entidade

- `insert`: envia `id` (UUIDv7), todos os campos obrigatórios e `client_mutation_id`.
- `update`: envia `id`, `row_version` (base) e **somente campos alterados**.
- `delete`: envia `id` e `row_version`; servidor grava `deleted_at`.
- Eventos append-only (`weighing`, `stock_movement`): apenas `insert`; correção é novo evento com `corrects_id` ou `adjust`.

**Update de cadastro (implementado para `animal_update`)**: envia `base_version`. Se divergir da versão atual, o servidor não aplica, grava em `sync_conflict` e responde `status: "conflict"` com `server` (versão atual) e `conflict_id`. O cliente reverte a edição local e oferece reaplicar com a versão atual; o escritório decide em `/conflitos`.

Quando a reaplicação vem com o `conflict_id` de origem, o servidor encerra esse conflito automaticamente como `resolved_local`. Ao descartar no aparelho, o conflito é marcado como `resolved_server` (dispensado), sem alterar o dado.

## 10. Segurança de transporte

- HTTPS obrigatório em produção; HSTS.
- Cookies `secure` em produção.
- Nenhum token em URL, exceto convite (token de uso único, expira em 7 dias).
- Logs nunca registram senha, token ou payload de sessão.

## 11. Evolução

- Campos novos são opcionais e ignoráveis (compatibilidade N-1).
- Breaking change só em `/api/v2` com 90 dias de convivência.
- OpenAPI gerado a partir de Zod no R2 (fonte única de verdade).

## 12. Perguntas abertas

1. Token de dispositivo dedicado para sync em background (R2) ou reutilizar cookie?
2. Sync por WebSocket/SSE para "empurrar" mudanças ou apenas pull periódico?
3. Limite de organizações por usuário (hoje ilimitado) e impacto em sessão/seletor.
