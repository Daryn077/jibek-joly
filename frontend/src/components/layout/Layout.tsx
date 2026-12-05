import { Link, NavLink, Outlet } from "react-router-dom";
import { useLocale } from "../../i18n";

export default function Layout() {
  const { lang, setLanguage, t } = useLocale();
  return <>
    <a className="skip-link" href="#main">{t("К содержанию", "Мазмұнға өту", "Skip to content")}</a>
    <header className="topbar"><div className="workspace top-inner">
      <Link className="brand" to="/planner"><img className="brand-logo" src="/logo-gold.png" alt="" width="54" height="42"/>JIBEK <span>Joly</span></Link>
      <nav aria-label={t("Разделы", "Бөлімдер", "Sections")}>
        <NavLink to="/planner">{t("Планировщик", "Жоспарлағыш", "Planner")}</NavLink>
        <NavLink to="/venues">{t("Площадки", "Орындар", "Venues")}</NavLink>
        <NavLink to="/trip">{t("Моя прогулка", "Менің серуенім", "My walk")}</NavLink>
        <NavLink to="/lab">{t("Лаборатория", "Зертхана", "Lab")}</NavLink>
        <NavLink to="/analytics">{t("Эксперименты", "Тәжірибелер", "Experiments")}</NavLink>
      </nav>
      <select className="language" aria-label={t("Язык", "Тіл", "Language")} value={lang}
        onChange={event => setLanguage(event.target.value as typeof lang)}>
        <option value="kk" lang="kk">Қазақша</option><option value="ru" lang="ru">Русский</option><option value="en" lang="en">English</option>
      </select>
    </div></header>
    <main id="main" className="workspace" tabIndex={-1}><Outlet/></main>
  </>;
}
