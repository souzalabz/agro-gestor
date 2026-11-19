"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { RefreshCw } from "lucide-react";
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
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { formatDueDate } from "@/lib/finance";
import {
  advanceReportDate,
  dueReportSchedules,
  localDateOnly,
  REPORT_OPTIONS,
  reportLabel,
  reportScheduleDue,
  WEEKDAY_LABELS,
  type ReportFrequency,
} from "@/lib/report-schedule";
import { getOfflineDb, type LocalReportSchedule } from "@/lib/offline/db";
import {
  archiveReportSchedule,
  getSyncSnapshot,
  recordReportSchedule,
  runReportSchedule,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type ScheduleData = {
  schedules: LocalReportSchedule[];
  snapshot: SyncSnapshot;
};

type ReportKey = (typeof REPORT_OPTIONS)[number]["key"];

function frequencyLabel(schedule: LocalReportSchedule): string {
  if (schedule.frequency === "weekly") {
    return `Semanal · ${WEEKDAY_LABELS[schedule.weekday ?? 0]}`;
  }
  return `Mensal · dia ${schedule.day_of_month ?? 1}`;
}

export function ReportSchedules({ canManage }: { canManage: boolean }) {
  const [data, setData] = useState<ScheduleData | null>(null);
  const [reportKey, setReportKey] = useState<ReportKey>(REPORT_OPTIONS[0].key);
  const [frequency, setFrequency] = useState<ReportFrequency>("weekly");
  const [weekday, setWeekday] = useState("1");
  const [dayOfMonth, setDayOfMonth] = useState("5");
  const [nextRunAt, setNextRunAt] = useState(localDateOnly());
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [schedules, snapshot] = await Promise.all([
      db.reportSchedules.toArray(),
      getSyncSnapshot(),
    ]);
    setData({ schedules, snapshot });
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

  const active = useMemo(
    () => (data?.schedules ?? []).filter((schedule) => schedule.active),
    [data],
  );
  const due = useMemo(
    () => dueReportSchedules(data?.schedules ?? []),
    [data],
  );
  const late = due.filter(
    (schedule) => schedule.next_run_at < localDateOnly(),
  ).length;

  function suggestNextRun(
    nextFrequency: ReportFrequency,
    nextWeekday: number | null,
    nextDay: number | null,
  ) {
    setNextRunAt(
      advanceReportDate(
        nextFrequency,
        nextWeekday,
        nextDay,
        localDateOnly(),
      ),
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setError(null);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextRunAt)) {
      setError("Informe a próxima geração.");
      return;
    }

    setBusy(true);
    try {
      await recordReportSchedule({
        reportKey,
        frequency,
        weekday: frequency === "weekly" ? Number(weekday) : null,
        dayOfMonth:
          frequency === "monthly" ? Number(dayOfMonth) : null,
        nextRunAt,
        notes: notes || null,
      });
      setNotes("");
      setMessage("Relatório agendado neste aparelho.");
      await load();
    } catch {
      setError("Não foi possível agendar o relatório.");
    } finally {
      setBusy(false);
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
      <Card className="mt-5">
        <CardContent className="py-8 text-center text-sm text-muted">
          Carregando a agenda de relatórios…
        </CardContent>
      </Card>
    );
  }

  return (
    <section className="mt-5 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Relatórios agendados</h2>
          <p className="text-sm text-muted">
            A agenda fica no aparelho e avisa no painel quando o relatório
            vence.
          </p>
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
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <SmallStat label="Agendados" value={String(active.length)} />
        <SmallStat
          label="Vencidos"
          value={String(due.length)}
          danger={due.length > 0}
        />
        <SmallStat
          label="Atrasados"
          value={String(late)}
          danger={late > 0}
        />
      </div>

      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>Agendar relatório</CardTitle>
            <CardDescription>
              Frequência semanal ou mensal, com próxima geração explícita.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Relatório" htmlFor="scheduleReport" required>
                  <Select
                    id="scheduleReport"
                    value={reportKey}
                    onChange={(event) =>
                      setReportKey(event.target.value as ReportKey)
                    }
                  >
                    {REPORT_OPTIONS.map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Frequência" htmlFor="scheduleFrequency" required>
                  <Select
                    id="scheduleFrequency"
                    value={frequency}
                    onChange={(event) => {
                      const next = event.target.value as ReportFrequency;
                      setFrequency(next);
                      suggestNextRun(
                        next,
                        next === "weekly" ? Number(weekday) : null,
                        next === "monthly" ? Number(dayOfMonth) : null,
                      );
                    }}
                  >
                    <option value="weekly">Semanal</option>
                    <option value="monthly">Mensal</option>
                  </Select>
                </Field>
              </div>

              {frequency === "weekly" ? (
                <Field label="Dia da semana" htmlFor="scheduleWeekday" required>
                  <Select
                    id="scheduleWeekday"
                    value={weekday}
                    onChange={(event) => {
                      setWeekday(event.target.value);
                      suggestNextRun("weekly", Number(event.target.value), null);
                    }}
                  >
                    {WEEKDAY_LABELS.map((label, index) => (
                      <option key={label} value={index}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : (
                <Field label="Dia do mês" htmlFor="scheduleDay" required>
                  <Input
                    id="scheduleDay"
                    inputMode="numeric"
                    value={dayOfMonth}
                    onChange={(event) => {
                      setDayOfMonth(event.target.value);
                      const day = Number(event.target.value);
                      if (day >= 1 && day <= 28) {
                        suggestNextRun("monthly", null, day);
                      }
                    }}
                    placeholder="5"
                  />
                </Field>
              )}

              <Field
                label="Próxima geração"
                htmlFor="scheduleNext"
                hint="A data pode ser ajustada."
                required
              >
                <Input
                  id="scheduleNext"
                  type="date"
                  value={nextRunAt}
                  onChange={(event) => setNextRunAt(event.target.value)}
                />
              </Field>

              <Field label="Observações" htmlFor="scheduleNotes">
                <Textarea
                  id="scheduleNotes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Quem recebe, o que conferir…"
                  maxLength={1000}
                />
              </Field>

              {error ? <Alert tone="error">{error}</Alert> : null}
              {message ? <Alert tone="success">{message}</Alert> : null}

              <Button type="submit" disabled={busy}>
                {busy ? "Agendando…" : "Agendar"}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : (
        <Alert tone="info">
          Seu papel permite consultar a agenda, mas não criar ou alterar.
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Agenda</CardTitle>
          <CardDescription>
            Relatórios ativos e vencidos; marcar como gerado avança a próxima
            data.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {active.length === 0 ? (
            <EmptyState
              title="Nenhum relatório agendado"
              description="Agende um relatório para receber o aviso no painel."
              className="px-3 py-8"
            />
          ) : (
            <ul className="divide-y divide-line">
              {active.map((schedule) => {
                const isDue = reportScheduleDue(schedule);
                const next = new Date(`${schedule.next_run_at}T12:00:00`);
                const days = Math.ceil(
                  (next.getTime() -
                    new Date(`${localDateOnly()}T12:00:00`).getTime()) /
                    86_400_000,
                );

                return (
                  <li key={schedule.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {reportLabel(schedule.report_key)}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {frequencyLabel(schedule)} · próxima{" "}
                          {formatDueDate(schedule.next_run_at)}
                        </p>
                        {schedule.last_run_at ? (
                          <p className="mt-1 text-[11px] text-muted">
                            Última geração {formatDueDate(schedule.last_run_at)}
                          </p>
                        ) : null}
                      </div>
                      <div className="shrink-0 text-right">
                        <Badge tone={isDue ? "danger" : "success"}>
                          {isDue
                            ? days < 0
                              ? `Atrasado ${Math.abs(days)} d`
                              : "Vence hoje"
                            : `Em ${days} d`}
                        </Badge>
                        <div className="mt-1 flex flex-col gap-1">
                          <Button
                            type="button"
                            size="sm"
                            onClick={async () => {
                              await runReportSchedule(schedule.id);
                              setMessage("Relatório marcado como gerado.");
                              await load();
                            }}
                          >
                            Marcar gerado
                          </Button>
                          {canManage ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={async () => {
                                await archiveReportSchedule(schedule.id);
                                await load();
                              }}
                            >
                              Desativar
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {schedule.notes ? (
                      <p className="mt-1 text-xs text-muted">
                        {schedule.notes}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

function SmallStat({
  label,
  value,
  danger = false,
}: {
  label: string;
  value: string;
  danger?: boolean;
}) {
  return (
    <Card>
      <CardContent className="pt-5">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">
          {label}
        </p>
        <p
          className={`mt-1 text-xl font-semibold tabular-nums ${
            danger ? "text-red-700" : ""
          }`}
        >
          {value}
        </p>
      </CardContent>
    </Card>
  );
}
