import { Clock, MapPinned, Settings2 } from "lucide-react";

/**
 * Стартовый экран планировщика: три логические области из ТЗ.
 * TODO (участник №2): формы, SVG-карта, Timeline, причины исключения.
 */
export default function PlannerPage() {
  const panels = [
    { title: "Настройки маршрута", icon: Settings2, text: "Время старта, бюджет, интерес, билет, редактирование площадок и переходов." },
    { title: "Интерактивная карта", icon: MapPinned, text: "Схема S, A, B, C, D, стрелки маршрута и время переходов. Схема условная." },
    { title: "Расписание и результаты", icon: Clock, text: "Timeline визитов, ожидание, запас времени, статус билета, исключённые площадки." },
  ];
  return (
    <section>
      <h2 className="mb-1 text-xl font-semibold text-emerald-deep">Планировщик культурного маршрута</h2>
      <p className="mb-6 text-sm text-ink/70">
        Каркас интерфейса. Расчёт маршрута выполняет backend (алгоритм C) — во frontend он не дублируется.
      </p>
      <div className="grid gap-4 lg:grid-cols-[320px_1fr_360px]">
        {panels.map(({ title, icon: Icon, text }) => (
          <div key={title} className="rounded-2xl border border-sand-dark bg-white/70 p-5 shadow-sm">
            <div className="mb-2 flex items-center gap-2 font-medium text-emerald-brand">
              <Icon size={18} className="text-gold" /> {title}
            </div>
            <p className="text-sm text-ink/70">{text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
