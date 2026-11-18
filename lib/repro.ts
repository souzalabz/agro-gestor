import type { ReproKind } from "@/lib/offline/db";

export const REPRO_KIND_LABELS: Record<ReproKind, string> = {
  heat: "Cio",
  insemination: "Inseminação",
  pregnancy_check: "Diagnóstico de gestação",
  calving: "Parto",
  abortion: "Aborto",
};

export const REPRO_KIND_OPTIONS: ReproKind[] = [
  "heat",
  "insemination",
  "pregnancy_check",
  "calving",
  "abortion",
];

export const INSEMINATION_METHOD_LABELS: Record<string, string> = {
  natural: "Monta natural",
  ai: "Inseminação artificial",
  iatf: "IATF",
};

export const INSEMINATION_METHOD_OPTIONS = ["natural", "ai", "iatf"] as const;
