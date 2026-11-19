import type {
  LocalAnimal,
  LocalHealthEvent,
  LocalHealthSchedule,
} from "@/lib/offline/db";

export type VaccinationStatus = {
  scheduleId: string;
  product: string;
  farmId: string;
  lotId: string | null;
  animalId: string | null;
  lastAppliedAt: string | null;
  nextDueAt: string;
  daysUntil: number;
  overdue: boolean;
  dueSoon: boolean;
};

function dayStart(value: string | number | Date): number {
  const date = value instanceof Date ? new Date(value) : new Date(value);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function addDays(dateOnly: string, days: number): string {
  const date = new Date(`${dateOnly.slice(0, 10)}T12:00:00`);
  date.setDate(date.getDate() + days);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function vaccinationStatuses(
  schedules: LocalHealthSchedule[],
  events: LocalHealthEvent[],
  animals: LocalAnimal[],
  options: { now?: number; windowDays?: number } = {},
): VaccinationStatus[] {
  const nowTime = dayStart(options.now ?? Date.now());
  const windowDays = options.windowDays ?? 30;
  const animalById = new Map(animals.map((animal) => [animal.id, animal]));

  return schedules
    .filter((schedule) => schedule.active)
    .map((schedule) => {
      const product = schedule.product.trim().toLowerCase();
      let lastAppliedAt: string | null = null;

      for (const event of events) {
        if (event.product.trim().toLowerCase() !== product) continue;

        const matches = schedule.animal_id
          ? event.animal_id === schedule.animal_id
          : schedule.lot_id
            ? event.lot_id === schedule.lot_id ||
              (event.animal_id
                ? animalById.get(event.animal_id)?.lot_id === schedule.lot_id
                : false)
            : event.farm_id === schedule.farm_id;

        if (!matches) continue;
        if (!lastAppliedAt || event.applied_at > lastAppliedAt) {
          lastAppliedAt = event.applied_at;
        }
      }

      const nextDueAt = lastAppliedAt
        ? addDays(lastAppliedAt, schedule.interval_days)
        : schedule.first_due_at.slice(0, 10);
      const nextTime = dayStart(`${nextDueAt}T12:00:00`);
      const daysUntil = Math.round((nextTime - nowTime) / 86_400_000);

      return {
        scheduleId: schedule.id,
        product: schedule.product,
        farmId: schedule.farm_id,
        lotId: schedule.lot_id,
        animalId: schedule.animal_id,
        lastAppliedAt,
        nextDueAt,
        daysUntil,
        overdue: daysUntil < 0,
        dueSoon: daysUntil <= windowDays,
      };
    })
    .sort(
      (a, b) =>
        a.nextDueAt.localeCompare(b.nextDueAt) ||
        a.product.localeCompare(b.product, "pt-BR"),
    );
}

export function dueVaccinations(
  schedules: LocalHealthSchedule[],
  events: LocalHealthEvent[],
  animals: LocalAnimal[],
  options: { now?: number; windowDays?: number } = {},
): VaccinationStatus[] {
  return vaccinationStatuses(schedules, events, animals, options).filter(
    (status) => status.dueSoon,
  );
}
