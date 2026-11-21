export type SearchEntry = {
  id: string;
  label: string;
  description: string;
  href: string;
  group: string;
};

export function normalizeSearch(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function filterSearch(
  entries: SearchEntry[],
  query: string,
  limit = 12,
): SearchEntry[] {
  const normalized = normalizeSearch(query);
  if (normalized.length === 0) return entries.slice(0, limit);

  const scored = entries
    .map((entry) => {
      const label = normalizeSearch(entry.label);
      const description = normalizeSearch(entry.description);
      let score = -1;
      if (label === normalized) score = 0;
      else if (label.startsWith(normalized)) score = 1;
      else if (label.includes(normalized)) score = 2;
      else if (description.includes(normalized)) score = 3;
      return { entry, score };
    })
    .filter((item) => item.score >= 0)
    .sort(
      (a, b) =>
        a.score - b.score ||
        a.entry.label.localeCompare(b.entry.label, "pt-BR"),
    );

  return scored.slice(0, limit).map((item) => item.entry);
}
