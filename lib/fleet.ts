import type { LocalMachine, LocalMachineLog } from "@/lib/offline/db";

export type MachineSummary = {
  machineId: string;
  name: string;
  farmId: string;
  kind: string;
  currentHour: number;
  initialHour: number;
  hoursWorked: number;
  totalCostCents: number;
  fuelCostCents: number;
  maintenanceCostCents: number;
  fuelLiters: number;
  costPerHourCents: number | null;
  serviceIntervalHours: number | null;
  lastServiceHour: number;
  nextServiceHour: number | null;
  dueInHours: number | null;
  serviceDue: boolean;
};

export function machineSummary(
  machine: LocalMachine,
  logs: LocalMachineLog[],
): MachineSummary {
  const mine = logs.filter((log) => log.machine_id === machine.id);
  const initialHour = Number(machine.initial_hour_meter) || 0;
  const maxLoggedHour = mine.reduce(
    (max, log) => Math.max(max, Number(log.hour_meter) || 0),
    0,
  );
  const currentHour = Math.max(
    initialHour,
    Number(machine.hour_meter) || 0,
    maxLoggedHour,
  );

  let totalCostCents = 0;
  let fuelCostCents = 0;
  let maintenanceCostCents = 0;
  let fuelLiters = 0;
  let lastServiceHour = initialHour;

  for (const log of mine) {
    totalCostCents += log.cost_cents;

    if (log.kind === "fuel") {
      fuelCostCents += log.cost_cents;
      const quantity = Number(log.quantity);
      if (Number.isFinite(quantity) && quantity > 0) {
        fuelLiters += quantity;
      }
    }

    if (log.kind === "maintenance" || log.kind === "service") {
      maintenanceCostCents += log.cost_cents;
      lastServiceHour = Math.max(lastServiceHour, Number(log.hour_meter) || 0);
    }
  }

  const interval = Number(machine.service_interval_hours ?? 0);
  const serviceIntervalHours =
    Number.isFinite(interval) && interval > 0 ? interval : null;
  const nextServiceHour =
    serviceIntervalHours === null
      ? null
      : lastServiceHour + serviceIntervalHours;
  const dueInHours =
    nextServiceHour === null ? null : nextServiceHour - currentHour;
  const hoursWorked = Math.max(0, currentHour - initialHour);

  return {
    machineId: machine.id,
    name: machine.name,
    farmId: machine.farm_id,
    kind: machine.kind,
    currentHour,
    initialHour,
    hoursWorked,
    totalCostCents,
    fuelCostCents,
    maintenanceCostCents,
    fuelLiters,
    costPerHourCents:
      hoursWorked > 0 ? Math.round(totalCostCents / hoursWorked) : null,
    serviceIntervalHours,
    lastServiceHour,
    nextServiceHour,
    dueInHours,
    serviceDue: dueInHours !== null && dueInHours <= 0,
  };
}

export type FleetSummary = {
  machines: MachineSummary[];
  totalCostCents: number;
  dueCount: number;
  costPerHourCents: number | null;
};

export function fleetSummary(
  machines: LocalMachine[],
  logs: LocalMachineLog[],
): FleetSummary {
  const summaries = machines
    .map((machine) => machineSummary(machine, logs))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  const totalCostCents = summaries.reduce(
    (total, machine) => total + machine.totalCostCents,
    0,
  );
  const totalHours = summaries.reduce(
    (total, machine) => total + machine.hoursWorked,
    0,
  );

  return {
    machines: summaries,
    totalCostCents,
    dueCount: summaries.filter((machine) => machine.serviceDue).length,
    costPerHourCents:
      totalHours > 0 ? Math.round(totalCostCents / totalHours) : null,
  };
}
