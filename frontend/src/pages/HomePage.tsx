import { ArrowRight, CalendarClock, Compass, MapPin, Route } from "lucide-react";
import { Link } from "react-router-dom";
import { venueInfo } from "../components/Shared";

const destinations = [["A", "Музыка", "Зал домбры"], ["B", "Ремёсла", "Мастерская орнамента"], ["D", "История", "Фотогалерея"]];
export default function HomePage() {
  return <>
    <section className="hero">
      <div className="shell hero-inner">
        <p className="eyebrow"><MapPin size={15}/> Культурный маршрут с учётом расписания</p>
        <h1>Культура<br/>в вашем <em>ритме</em></h1>
        <p>От звуков домбры до узоров мастерской. Соберите прогулку по культурному кварталу с учётом расписания и билета.</p>
        <div className="actions"><Link className="button gold" to="/planner">Построить маршрут <ArrowRight size={19}/></Link><Link className="button glass" to="/explore">Посмотреть площадки</Link></div>
      </div>
      <div className="ornament" aria-hidden="true"/>
    </section>
    <section className="shell benefits" aria-label="Возможности">{[
      [Compass, "По вашим интересам", "Музыка, ремёсла и история культурного квартала."],
      [CalendarClock, "С учётом расписания", "Время в пути, часы работы и обязательный сеанс."],
      [Route, "Гибкая прогулка", "Планы обновятся после визита с учётом фактического времени."],
    ].map(([Icon, title, description]) => {
      const BenefitIcon = Icon as typeof Compass;
      return <article key={String(title)}><span className="feature-icon"><BenefitIcon size={23}/></span><div><h2>{String(title)}</h2><p>{String(description)}</p></div></article>;
    })}</section>
    <section className="shell section destinations">
      <div className="section-title"><div><p className="eyebrow">Учебный квартал</p><h2>Площадки культурного квартала</h2></div><Link className="text-link" to="/explore">Все площадки <ArrowRight size={18}/></Link></div>
      <div className="destination-grid">{destinations.map(([id, tag, name]) => <Link className="destination" key={id} to={"/explore#" + id}>
        <img src={venueInfo[id].image} alt="" loading="lazy"/><div><span>{tag}</span><h3>{name}</h3></div><ArrowRight size={20}/>
      </Link>)}</div>
    </section>
  </>;
}
