import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const supported = ["kk", "ru", "en"] as const;
type Language = typeof supported[number];
type Text = (ru: string, kk: string, en: string) => string;
const Locale = createContext<{ lang: Language; setLanguage: (value: Language) => void }>({ lang: "ru", setLanguage: () => {} });
const names: Record<string, [string, string, string]> = {
  A: ["Зал домбры", "Домбыра залы", "Dombra Hall"],
  B: ["Мастерская орнамента", "Ою-өрнек шеберханасы", "Ornament Workshop"],
  C: ["Аудиоархив", "Аудиомұрағат", "Audio Archive"],
  D: ["Фотогалерея", "Фотогалерея", "Photography Gallery"],
  S: ["Старт", "Бастау", "Start"],
  music: ["Музыка", "Музыка", "Music"],
  crafts: ["Ремёсла", "Қолөнер", "Crafts"],
  history: ["История", "Тарих", "History"],
};
const venueDescriptions: Record<string, [string, string, string]> = {
  A: ["Зал казахской домбры и традиционной музыки.", "Қазақ домбырасы мен дәстүрлі музыка залы.", "Hall dedicated to the Kazakh dombra and traditional music."],
  B: ["Мастерская традиционного орнамента.", "Дәстүрлі ою-өрнек шеберханасы.", "Workshop for traditional ornamentation."],
  C: ["Архив музыкальных записей.", "Музыкалық жазбалар мұрағаты.", "Archive of musical recordings."],
  D: ["Выставка исторических фотографий.", "Тарихи фотосуреттер көрмесі.", "Exhibition of historical photographs."],
};

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [lang, setLanguage] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem("jibek-locale");
      return supported.find(lang => lang === saved) ?? "ru";
    } catch { return "ru"; }
  });
  useEffect(() => {
    document.documentElement.lang = lang;
    try { localStorage.setItem("jibek-locale", lang); } catch { /* Session preference still works. */ }
  }, [lang]);
  return <Locale.Provider value={{ lang, setLanguage }}>{children}</Locale.Provider>;
}

export function useLocale() {
  const { lang, setLanguage } = useContext(Locale);
  const t: Text = (ru, kk, en) => lang === "en" ? en : lang === "kk" ? kk : ru;
  return {
    lang, setLanguage, t,
    name: (id: string, fallback = id) => names[id] ? t(...names[id]) : fallback,
    description: (id: string, fallback: string) => venueDescriptions[id] ? t(...venueDescriptions[id]) : fallback,
  };
}
