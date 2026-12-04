/** TODO (участник №2, при наличии времени): визуализация GET /api/v1/experiments/results (Recharts). */
export default function AnalyticsPage() {
  return (
    <section className="rounded-2xl border border-sand-dark bg-white/70 p-6">
      <h2 className="text-xl font-semibold text-emerald-deep">Аналитика экспериментов</h2>
      <p className="mt-2 text-sm text-ink/70">
        Результаты появятся после реального запуска <code>python -m experiments.run</code>.
      </p>
    </section>
  );
}
