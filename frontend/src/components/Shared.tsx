import { AlertCircle, ArrowRight, Compass, LoaderCircle } from "lucide-react";
import { Link } from "react-router-dom";
import type { ReactNode } from "react";

export function Heading({ category, title, children }: { category: string; title: string; children?: ReactNode }) {
  return <header className="page-heading"><p className="eyebrow">{category}</p><h1>{title}</h1>{children && <p>{children}</p>}</header>;
}
export function ErrorNotice({ children }: { children: ReactNode }) {
  return <div className="notice error" role="alert"><AlertCircle size={19}/><div>{children}</div></div>;
}
export function Loading({ children = "Загрузка…" }: { children?: ReactNode }) {
  return <p className="notice" role="status"><LoaderCircle className="spin" size={18}/>{children}</p>;
}
export function Empty({ children, planner = false }: { children: ReactNode; planner?: boolean }) {
  return <div className="empty card"><Compass size={30}/><p>{children}</p>{planner && <Link className="button primary" to="/planner">Построить маршрут <ArrowRight size={17}/></Link>}</div>;
}
export const venueInfo: Record<string, { image: string; description: string }> = {
  A: { image: "/dombra.webp", description: "Двухструнная домбра и традиция кюя — знакомство со звучанием казахской степи." },
  B: { image: "/ornament.webp", description: "Узоры казахского войлока, вышивка и работа мастеров с традиционным орнаментом." },
  C: { image: "/archive.webp", description: "Звуковая коллекция с архивными записями народной музыки и голосами исполнителей." },
  D: { image: "/gallery.webp", description: "Повседневная жизнь Казахстана в деталях, запечатлённых на архивных фотографиях." },
};
