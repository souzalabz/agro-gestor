# ADR 0003 — Tenancy organização → fazenda

- **Status:** aceito
- **Data:** 2026-11-17

## Contexto
Um cliente pode ter mais de uma fazenda. A cobrança é por conta (organização), mas o acesso e os dados operacionais são por fazenda. Precisamos de escopo por fazenda sem duplicar usuários.

## Decisão
Modelo de três níveis: `organization` (conta/assinatura) → `farm` (operação) → recursos. O vínculo usuário↔organização é `membership` com papel; o escopo opcional por fazenda é `membership_farm` (ausência de linhas = todas as fazendas).

## Alternativas consideradas
1. **Usuário direto na fazenda** — simples, mas duplica usuários e perde a noção de conta.
2. **Só organização** — não permite restringir gerente a uma fazenda.
3. **Organização + fazenda com escopo opcional** — equilíbrio entre simplicidade e controle.

## Consequências
**Positivas:** cobrança por conta; acesso granular; troca de organização sem novo login.
**Negativas:** duas tabelas de vínculo; políticas RLS consultam membership + membership_farm; convite precisa considerar escopo.

## Como reverter
Migrar `membership_farm` para coluna `farm_ids uuid[]` é possível, mas perde FK e integridade. Não recomendado.
