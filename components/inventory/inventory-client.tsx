"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Package, Plus, RefreshCw } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Select } from "@/components/ui/field";
import {
  getOfflineDb,
  type LocalFarm,
  type LocalItem,
  type LocalStockMovement,
  type LocalWarehouse,
} from "@/lib/offline/db";
import {
  getSyncSnapshot,
  recordItem,
  recordStockCount,
  recordStockMovement,
  recordStockTransfer,
  recordWarehouse,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type InventoryData = {
  farms: LocalFarm[];
  items: LocalItem[];
  warehouses: LocalWarehouse[];
  movements: LocalStockMovement[];
  snapshot: SyncSnapshot;
};

const UNITS = ["kg", "L", "sc", "un", "t", "m"];

function formatQuantity(value: number): string {
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
}

export function InventoryClient({ canManage }: { canManage: boolean }) {
  const [data, setData] = useState<InventoryData | null>(null);

  const [warehouseId, setWarehouseId] = useState("");
  const [itemId, setItemId] = useState("");
  const [kind, setKind] = useState<"in" | "out">("out");
  const [quantity, setQuantity] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [reason, setReason] = useState("");
  const [moveMessage, setMoveMessage] = useState<string | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [moveBusy, setMoveBusy] = useState(false);

  const [itemName, setItemName] = useState("");
  const [itemUnit, setItemUnit] = useState("kg");
  const [itemMin, setItemMin] = useState("");
  const [itemMessage, setItemMessage] = useState<string | null>(null);
  const [itemError, setItemError] = useState<string | null>(null);

  const [warehouseName, setWarehouseName] = useState("");
  const [warehouseFarmId, setWarehouseFarmId] = useState("");
  const [warehouseMessage, setWarehouseMessage] = useState<string | null>(
    null,
  );
  const [warehouseError, setWarehouseError] = useState<string | null>(null);

  const [transferFrom, setTransferFrom] = useState("");
  const [transferTo, setTransferTo] = useState("");
  const [transferItem, setTransferItem] = useState("");
  const [transferQuantity, setTransferQuantity] = useState("");
  const [transferMessage, setTransferMessage] = useState<string | null>(null);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [transferBusy, setTransferBusy] = useState(false);

  const [countWarehouse, setCountWarehouse] = useState("");
  const [countItem, setCountItem] = useState("");
  const [countQuantity, setCountQuantity] = useState("");
  const [countMessage, setCountMessage] = useState<string | null>(null);
  const [countError, setCountError] = useState<string | null>(null);
  const [countBusy, setCountBusy] = useState(false);

  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [farms, items, warehouses, movements, snapshot] = await Promise.all([
      db.farms.orderBy("name").toArray(),
      db.items.orderBy("name").toArray(),
      db.warehouses.orderBy("name").toArray(),
      db.stockMovements.toArray(),
      getSyncSnapshot(),
    ]);

    setData({ farms, items, warehouses, movements, snapshot });
    setWarehouseId((current) => current || warehouses[0]?.id || "");
    setItemId((current) => current || items[0]?.id || "");
    setWarehouseFarmId((current) => current || farms[0]?.id || "");
    setTransferFrom((current) => current || warehouses[0]?.id || "");
    setTransferTo(
      (current) =>
        current || warehouses[1]?.id || warehouses[0]?.id || "",
    );
    setTransferItem((current) => current || items[0]?.id || "");
    setCountWarehouse((current) => current || warehouses[0]?.id || "");
    setCountItem((current) => current || items[0]?.id || "");
  }, []);

  useEffect(() => {
    let active = true;

    const run = () => {
      if (active) void load();
    };

    run();
    window.addEventListener("agro:sync", run);
    return () => {
      active = false;
      window.removeEventListener("agro:sync", run);
    };
  }, [load]);

  async function handleMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMoveMessage(null);
    setMoveError(null);

    const warehouse = data?.warehouses.find(
      (candidate) => candidate.id === warehouseId,
    );
    const value = Number(quantity.replace(",", "."));

    if (!warehouse) {
      setMoveError("Escolha o depósito.");
      return;
    }
    if (!itemId) {
      setMoveError("Escolha o insumo.");
      return;
    }
    if (!Number.isFinite(value) || value <= 0 || value > 1_000_000) {
      setMoveError("Informe uma quantidade válida.");
      return;
    }

    setMoveBusy(true);
    try {
      const cost =
        kind === "in" && unitCost.trim()
          ? Math.round(Number(unitCost.replace(",", ".")) * 100)
          : null;

      if (cost !== null && (!Number.isFinite(cost) || cost < 0)) {
        setMoveError("Informe um custo válido em reais.");
        setMoveBusy(false);
        return;
      }

      await recordStockMovement({
        farmId: warehouse.farm_id,
        warehouseId,
        itemId,
        quantity: value,
        kind,
        unitCostCents: cost,
        reason: reason || null,
      });
      setQuantity("");
      setUnitCost("");
      setReason("");
      setMoveMessage("Movimento registrado neste aparelho.");
      await load();
    } catch {
      setMoveError("Não foi possível registrar a baixa.");
    } finally {
      setMoveBusy(false);
    }
  }

  async function handleCreateItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setItemMessage(null);
    setItemError(null);

    if (itemName.trim().length === 0) {
      setItemError("Informe o nome do insumo.");
      return;
    }

    try {
      await recordItem({
        name: itemName,
        unit: itemUnit,
        minStock: itemMin.trim() ? Number(itemMin) : null,
      });
      setItemName("");
      setItemMin("");
      setItemMessage("Insumo salvo neste aparelho.");
      await load();
    } catch {
      setItemError("Não foi possível salvar o insumo.");
    }
  }

  async function handleCreateWarehouse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWarehouseMessage(null);
    setWarehouseError(null);

    if (!warehouseFarmId || warehouseName.trim().length === 0) {
      setWarehouseError("Informe a fazenda e o nome do depósito.");
      return;
    }

    try {
      await recordWarehouse({
        farmId: warehouseFarmId,
        name: warehouseName,
      });
      setWarehouseName("");
      setWarehouseMessage("Depósito salvo neste aparelho.");
      await load();
    } catch {
      setWarehouseError("Não foi possível salvar o depósito.");
    }
  }

  async function handleTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTransferMessage(null);
    setTransferError(null);

    const from = data?.warehouses.find((w) => w.id === transferFrom);
    const to = data?.warehouses.find((w) => w.id === transferTo);
    const value = Number(transferQuantity.replace(",", "."));

    if (!from || !to) {
      setTransferError("Escolha os dois depósitos.");
      return;
    }
    if (from.id === to.id) {
      setTransferError("Origem e destino precisam ser diferentes.");
      return;
    }
    if (!transferItem) {
      setTransferError("Escolha o insumo.");
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      setTransferError("Informe uma quantidade válida.");
      return;
    }

    setTransferBusy(true);
    try {
      await recordStockTransfer({
        farmId: from.farm_id,
        fromWarehouseId: from.id,
        toWarehouseId: to.id,
        itemId: transferItem,
        quantity: value,
      });
      setTransferQuantity("");
      setTransferMessage("Transferência registrada neste aparelho.");
      await load();
    } catch {
      setTransferError("Não foi possível registrar a transferência.");
    } finally {
      setTransferBusy(false);
    }
  }

  async function handleCount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCountMessage(null);
    setCountError(null);

    const warehouse = data?.warehouses.find((w) => w.id === countWarehouse);
    const value = Number(countQuantity.replace(",", "."));

    if (!warehouse) {
      setCountError("Escolha o depósito.");
      return;
    }
    if (!countItem) {
      setCountError("Escolha o insumo.");
      return;
    }
    if (!Number.isFinite(value) || value < 0) {
      setCountError("Informe a quantidade contada.");
      return;
    }

    setCountBusy(true);
    try {
      const result = await recordStockCount({
        farmId: warehouse.farm_id,
        warehouseId: warehouse.id,
        itemId: countItem,
        countedQuantity: value,
      });
      setCountQuantity("");
      setCountMessage(
        Math.abs(result.delta) < 0.0005
          ? "Contagem confere com o saldo."
          : `Contagem registrada. Ajuste de ${result.delta.toLocaleString(
              "pt-BR",
              { maximumFractionDigits: 3 },
            )}.`,
      );
      await load();
    } catch {
      setCountError("Não foi possível registrar a contagem.");
    } finally {
      setCountBusy(false);
    }
  }

  async function handleSync() {
    setBusy(true);
    try {
      await syncNow();
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted">
          Carregando o estoque deste aparelho…
        </CardContent>
      </Card>
    );
  }

  const balances = new Map<string, number>();
  for (const movement of data.movements) {
    const value = Number(movement.quantity);
    const current = balances.get(movement.item_id) ?? 0;
    const signed =
      movement.kind === "out" || movement.kind === "transfer_out"
        ? -value
        : value;
    balances.set(movement.item_id, current + signed);
  }

  const farmNames = new Map(data.farms.map((farm) => [farm.id, farm.name]));
  const warehouseNames = new Map(
    data.warehouses.map((warehouse) => [warehouse.id, warehouse.name]),
  );

  return (
    <div className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Movimentar estoque</CardTitle>
            <CardDescription>
              Entrada ou baixa de insumo. O saldo é calculado pelos movimentos e
              funciona sem sinal.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.items.length === 0 || data.warehouses.length === 0 ? (
              <Alert tone="info">
                {canManage
                  ? "Cadastre pelo menos um insumo e um depósito abaixo para começar."
                  : "Ainda não há insumo ou depósito baixado neste aparelho. Peça ao escritório para cadastrar e sincronize."}
              </Alert>
            ) : (
              <form onSubmit={handleMovement} className="space-y-4">
                <Field label="Depósito" htmlFor="warehouse" required>
                  <Select
                    id="warehouse"
                    value={warehouseId}
                    onChange={(event) => setWarehouseId(event.target.value)}
                  >
                    {data.warehouses.map((warehouse) => (
                      <option key={warehouse.id} value={warehouse.id}>
                        {warehouse.name} ·{" "}
                        {farmNames.get(warehouse.farm_id) ?? "Fazenda"}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Insumo" htmlFor="item" required>
                  <Select
                    id="item"
                    value={itemId}
                    onChange={(event) => setItemId(event.target.value)}
                  >
                    {data.items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.unit})
                      </option>
                    ))}
                  </Select>
                </Field>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Tipo" htmlFor="kind" required>
                    <Select
                      id="kind"
                      value={kind}
                      onChange={(event) =>
                        setKind(event.target.value as "in" | "out")
                      }
                    >
                      <option value="out">Saída</option>
                      <option value="in">Entrada</option>
                    </Select>
                  </Field>
                  <Field label="Quantidade" htmlFor="quantity" required>
                    <Input
                      id="quantity"
                      inputMode="decimal"
                      placeholder="Ex.: 25"
                      value={quantity}
                      onChange={(event) => setQuantity(event.target.value)}
                    />
                  </Field>
                  <Field label="Motivo" htmlFor="reason">
                    <Input
                      id="reason"
                      placeholder="Adubação, compra…"
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      maxLength={200}
                    />
                  </Field>
                </div>

                {kind === "in" ? (
                  <Field
                    label="Custo unitário (R$)"
                    htmlFor="unitCost"
                    hint="Opcional. Ex.: 2,35 por kg."
                  >
                    <Input
                      id="unitCost"
                      inputMode="decimal"
                      value={unitCost}
                      onChange={(event) => setUnitCost(event.target.value)}
                      placeholder="2,35"
                    />
                  </Field>
                ) : null}

                {moveError ? <Alert tone="error">{moveError}</Alert> : null}
                {moveMessage ? (
                  <Alert tone="success">{moveMessage}</Alert>
                ) : null}

                <Button type="submit" disabled={moveBusy} className="w-full">
                  {moveBusy ? "Registrando…" : "Registrar movimento"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Transferir entre depósitos</CardTitle>
            <CardDescription>
              Sai de um depósito e entra em outro na mesma operação.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.warehouses.length < 2 ? (
              <Alert tone="info">
                Cadastre pelo menos dois depósitos para transferir.
              </Alert>
            ) : (
              <form onSubmit={handleTransfer} className="space-y-3">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="De" htmlFor="transferFrom" required>
                    <Select
                      id="transferFrom"
                      value={transferFrom}
                      onChange={(event) => setTransferFrom(event.target.value)}
                    >
                      {data.warehouses.map((warehouse) => (
                        <option key={warehouse.id} value={warehouse.id}>
                          {warehouse.name}
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <Field label="Para" htmlFor="transferTo" required>
                    <Select
                      id="transferTo"
                      value={transferTo}
                      onChange={(event) => setTransferTo(event.target.value)}
                    >
                      {data.warehouses.map((warehouse) => (
                        <option key={warehouse.id} value={warehouse.id}>
                          {warehouse.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Insumo" htmlFor="transferItem" required>
                    <Select
                      id="transferItem"
                      value={transferItem}
                      onChange={(event) => setTransferItem(event.target.value)}
                    >
                      {data.items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({item.unit})
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <Field label="Quantidade" htmlFor="transferQuantity" required>
                    <Input
                      id="transferQuantity"
                      inputMode="decimal"
                      value={transferQuantity}
                      onChange={(event) =>
                        setTransferQuantity(event.target.value)
                      }
                      placeholder="Ex.: 10"
                    />
                  </Field>
                </div>

                {transferError ? (
                  <Alert tone="error">{transferError}</Alert>
                ) : null}
                {transferMessage ? (
                  <Alert tone="success">{transferMessage}</Alert>
                ) : null}

                <Button type="submit" variant="secondary" disabled={transferBusy}>
                  {transferBusy ? "Transferindo…" : "Transferir"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Contagem de inventário</CardTitle>
            <CardDescription>
              Informe o saldo contado; o ajuste é calculado automaticamente.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCount} className="space-y-3">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Depósito" htmlFor="countWarehouse" required>
                  <Select
                    id="countWarehouse"
                    value={countWarehouse}
                    onChange={(event) => setCountWarehouse(event.target.value)}
                  >
                    {data.warehouses.map((warehouse) => (
                      <option key={warehouse.id} value={warehouse.id}>
                        {warehouse.name}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Insumo" htmlFor="countItem" required>
                  <Select
                    id="countItem"
                    value={countItem}
                    onChange={(event) => setCountItem(event.target.value)}
                  >
                    {data.items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.unit})
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              <Field label="Quantidade contada" htmlFor="countQuantity" required>
                <Input
                  id="countQuantity"
                  inputMode="decimal"
                  value={countQuantity}
                  onChange={(event) => setCountQuantity(event.target.value)}
                  placeholder="Ex.: 80"
                />
              </Field>

              {countError ? <Alert tone="error">{countError}</Alert> : null}
              {countMessage ? (
                <Alert tone="success">{countMessage}</Alert>
              ) : null}

              <Button type="submit" variant="secondary" disabled={countBusy}>
                {countBusy ? "Contando…" : "Registrar contagem"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {canManage ? (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Novo insumo</CardTitle>
                <CardDescription>
                  Catálogo da organização, compartilhado entre fazendas.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateItem} className="space-y-3">
                  <Field label="Nome" htmlFor="itemName" required>
                    <Input
                      id="itemName"
                      value={itemName}
                      onChange={(event) => setItemName(event.target.value)}
                      placeholder="Ex.: Ureia 45%"
                      maxLength={120}
                    />
                  </Field>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Unidade" htmlFor="itemUnit" required>
                      <Select
                        id="itemUnit"
                        value={itemUnit}
                        onChange={(event) => setItemUnit(event.target.value)}
                      >
                        {UNITS.map((unit) => (
                          <option key={unit} value={unit}>
                            {unit}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Estoque mínimo" htmlFor="itemMin">
                      <Input
                        id="itemMin"
                        inputMode="decimal"
                        value={itemMin}
                        onChange={(event) => setItemMin(event.target.value)}
                        placeholder="Opcional"
                      />
                    </Field>
                  </div>

                  {itemError ? <Alert tone="error">{itemError}</Alert> : null}
                  {itemMessage ? (
                    <Alert tone="success">{itemMessage}</Alert>
                  ) : null}

                  <Button type="submit" variant="secondary">
                    <Plus className="size-4" aria-hidden />
                    Criar insumo
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Novo depósito</CardTitle>
                <CardDescription>
                  Galpão, barracão ou paiol de uma fazenda.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateWarehouse} className="space-y-3">
                  <Field label="Fazenda" htmlFor="warehouseFarm" required>
                    <Select
                      id="warehouseFarm"
                      value={warehouseFarmId}
                      onChange={(event) =>
                        setWarehouseFarmId(event.target.value)
                      }
                    >
                      {data.farms.map((farm) => (
                        <option key={farm.id} value={farm.id}>
                          {farm.name}
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <Field label="Nome" htmlFor="warehouseName" required>
                    <Input
                      id="warehouseName"
                      value={warehouseName}
                      onChange={(event) => setWarehouseName(event.target.value)}
                      placeholder="Ex.: Galpão da sede"
                      maxLength={120}
                    />
                  </Field>

                  {warehouseError ? (
                    <Alert tone="error">{warehouseError}</Alert>
                  ) : null}
                  {warehouseMessage ? (
                    <Alert tone="success">{warehouseMessage}</Alert>
                  ) : null}

                  <Button type="submit" variant="secondary">
                    <Plus className="size-4" aria-hidden />
                    Criar depósito
                  </Button>
                </form>
              </CardContent>
            </Card>
          </>
        ) : null}

        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-5">
            <div className="text-xs text-muted">
              {data.items.length} insumo(s) · {data.warehouses.length}{" "}
              depósito(s) · {data.snapshot.pending} pendente(s)
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleSync}
              disabled={busy}
            >
              <RefreshCw className="size-4" aria-hidden />
              Sincronizar agora
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Saldo por insumo</CardTitle>
          <CardDescription>
            Calculado a partir dos movimentos registrados, inclusive os pendentes
            de sincronização.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.items.length === 0 ? (
            <EmptyState
              title="Nenhum insumo cadastrado"
              description={
                canManage
                  ? "Cadastre o primeiro insumo para controlar o estoque."
                  : "Peça ao escritório para cadastrar insumos e sincronize."
              }
              className="px-3 py-8"
            />
          ) : (
            <ul className="divide-y divide-line">
              {data.items.map((item) => {
                const balance = balances.get(item.id) ?? 0;
                const minimum = item.min_stock ? Number(item.min_stock) : null;
                const belowMinimum =
                  minimum !== null && balance < minimum;

                return (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-100 text-brand-800">
                        <Package className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{item.name}</p>
                        <p className="text-xs text-muted">
                          unidade {item.unit}
                          {minimum !== null
                            ? ` · mínimo ${formatQuantity(minimum)}`
                            : ""}
                        </p>
                      </div>
                    </div>

                    <Badge tone={belowMinimum ? "danger" : "neutral"}>
                      {formatQuantity(balance)} {item.unit}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}

          {data.warehouses.length > 0 ? (
            <p className="mt-4 text-xs text-muted">
              Depósitos:{" "}
              {data.warehouses
                .map(
                  (warehouse) =>
                    `${warehouse.name} (${farmNames.get(warehouse.farm_id) ?? "fazenda"})`,
                )
                .join(" · ")}
            </p>
          ) : null}

          {data.movements.length > 0 ? (
            <p className="mt-2 text-xs text-muted">
              Último movimento:{" "}
              {warehouseNames.get(
                data.movements[data.movements.length - 1].warehouse_id,
              ) ?? "depósito"}{" "}
              ·{" "}
              {formatQuantity(
                Number(data.movements[data.movements.length - 1].quantity),
              )}{" "}
              {data.movements[data.movements.length - 1].kind === "out"
                ? "de saída"
                : "de entrada"}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
