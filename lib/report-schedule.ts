import type { LocalReportSchedule } from "@/lib/offline/db";

export const REPORT_OPTIONS = [
  { key: "herd", label: "Rebanho" },
  { key: "stock", label: "Estoque" },
  { key: "finance", label: "Financeiro" },
  { key: "harvest", label: "Colheita" },
  { key: "health", label: "Sanidade" },
  { key: "costs", label: "Custos por talhão" },
] as const;

export const WEEKDAY_LABELS = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
];

export type ReportFrequency = "weekly" | "monthly";

function formatDateOnly(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(date.getDate()).padStart(2, "0")}`;
}

function parseDateOnly(value: string): Date {
  return new Date(`${value.slice(0, 10)}T12:00:00`);
}

export function advanceReportDate(
  frequency: ReportFrequency,
  weekday: number | null,
  dayOfMonth: number | null,
  fromDate: string,
): string {
  const date = parseDateOnly(fromDate);

  if (frequency === "weekly") {
    const target = weekday ?? date.getDay();
    let delta = (target - date.getDay() + 7) % 7;
    if (delta === 0) delta = 7;
    date.setDate(date.getDate() + delta);
    return formatDateOnly(date);
  }

  const day = dayOfMonth ?? date.getDate();
  const next = new Date(date.getFullYear(), date.getMonth() + 1, day);
  return formatDateOnly(next);
}

export function localDateOnly(date = new Date()): string {
  return formatDateOnly(date);
}

export function reportScheduleDue(
  schedule: LocalReportSchedule,
  today = localDateOnly(),
): boolean {
  return schedule.active && schedule.next_run_at <= today;
}

export function dueReportSchedules(
  schedules: LocalReportSchedule[],
  today = localDateOnly(),
): LocalReportSchedule[] {
  return schedules
    .filter((schedule) => reportScheduleDue(schedule, today))
    .sort((a, b) => a.next_run_at.localeCompare(b.next_run_at));
}

export function reportLabel(key: string): string {
  return REPORT_OPTIONS.find((option) => option.key === key)?.label ?? key;
}
