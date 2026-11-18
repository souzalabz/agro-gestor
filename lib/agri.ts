export const OPERATION_LABELS = {
  soil_prep: "Preparo de solo",
  planting: "Plantio",
  spraying: "Pulverização",
  fertilizing: "Adubação",
  harvest: "Colheita",
  other: "Outra operação",
} as const;

export type OperationKind = keyof typeof OPERATION_LABELS;

export const OPERATION_OPTIONS = Object.keys(
  OPERATION_LABELS,
) as OperationKind[];
