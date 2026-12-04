import { NavLink, Outlet } from "react-router-dom";
import { BarChart3, Footprints, Map } from "lucide-react";
import HealthBadge from "../common/HealthBadge";

const links = [
  { to: "/", label: "Планировщик", icon: Map, end: true },
  { to: "/trip", label: "Прогулка", icon: Footprints, end: false },
  { to: "/analytics", label: "Эксперименты", icon: BarChart3, end: false },
];

export default function Layout() {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-emerald-brand text-white">
        <div className="mx-auto max-w-7xl px-6 py-4 flex items-center justify-between gap-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-wide">
              JIBEK <span className="text-gold">Joly</span>
            </h1>
            <p className="text-sm text-white/80">Ұлы Жібек жолы — жаңа цифрлық бағыт</p>
          </div>
          <nav className="flex gap-2">
            {links.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition ${
                    isActive ? "bg-white/15 text-gold" : "hover:bg-white/10"
                  }`
                }
              >
                <Icon size={16} /> {label}
              </NavLink>
            ))}
          </nav>
          <HealthBadge />
        </div>
        <div className="ornament-border" />
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-6">
        <Outlet />
      </main>
      <footer className="py-4 text-center text-xs text-ink/60">
        JIBEK Joly · IT FEST ASTANA 2026 — Co-Pilot · данные условные, карта схематическая
      </footer>
    </div>
  );
}
