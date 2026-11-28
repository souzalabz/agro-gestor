export default function AppLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Carregando">
      <div className="h-8 w-56 animate-pulse rounded-lg bg-line/60" />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="h-24 animate-pulse rounded-xl bg-line/40" />
        <div className="h-24 animate-pulse rounded-xl bg-line/40" />
        <div className="h-24 animate-pulse rounded-xl bg-line/40" />
      </div>
      <div className="h-72 animate-pulse rounded-xl bg-line/30" />
    </div>
  );
}
