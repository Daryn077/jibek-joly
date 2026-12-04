import { Compass, Menu, X } from "lucide-react";
import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { mocked } from "../../services/api";

const links = [["/", "Главная"], ["/planner", "Планировщик"], ["/explore", "Площадки"], ["/trip", "Прогулка"], ["/analytics", "Аналитика"]];
export default function Layout() {
  const [menu, setMenu] = useState(false);
  const location = useLocation();
  const inCity = location.pathname.startsWith("/city");
  const nav = inCity ? links.map(([path, label]) => [path === "/trip" ? "/city/trip" : path, label]) : links;
  return <>
    <a className="skip-link" href="#main">К содержимому</a>
    <header className="topbar"><div className="shell top-inner">
      <Link to="/" className="brand" onClick={() => setMenu(false)}><span className="brand-icon"><Compass size={24}/></span><span>JIBEK <i>Joly</i></span></Link>
      <button className="icon-button menu-toggle" aria-expanded={menu} aria-controls="main-nav" aria-label={menu ? "Закрыть меню" : "Открыть меню"} onClick={() => setMenu(!menu)}>{menu ? <X/> : <Menu/>}</button>
      <nav id="main-nav" aria-label="Основная навигация" className={menu ? "open" : ""}>{nav.map(([path, label]) =>
        <NavLink key={path} to={path} end={path === "/" || path === "/city"} onClick={() => { setMenu(false); window.scrollTo(0, 0); }}>{label}</NavLink>)}</nav>
      {mocked && !inCity && location.pathname !== "/analytics" && <span className="mode" title="Используется локальный демо API">Демо · Mock API</span>}
    </div></header>
    <main id="main" key={location.pathname} tabIndex={-1}><Outlet/></main>
    <footer><div className="shell footer-inner"><Link to="/" className="brand"><Compass size={21}/> JIBEK <i>Joly</i></Link><span>IT FEST 2026 · Culture &amp; TravelTech</span></div></footer>
  </>;
}
