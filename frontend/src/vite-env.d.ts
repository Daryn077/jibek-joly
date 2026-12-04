/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_API_MODE?: "mock" | "real";
  readonly VITE_CITY_API_MODE?: "mock" | "real";
  readonly VITE_OSM_TILE_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
