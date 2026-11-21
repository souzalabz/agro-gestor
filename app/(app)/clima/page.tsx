import { WeatherClient } from "@/components/weather/weather-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";

export default async function WeatherPage() {
  const session = await requireSession();
  if (!session.active) return null;

  return (
    <div>
      <PageHeader
        title="Clima"
        description="Previsão por fazenda com cache no aparelho. Atualiza quando há conexão e continua mostrando a última previsão offline."
      />
      <WeatherClient />
    </div>
  );
}
