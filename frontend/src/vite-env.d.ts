/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_API_MODE?: "mock" | "real";
  readonly VITE_GEOCODER_URL?: string;
  readonly VITE_OVERPASS_URL?: string;
  readonly VITE_FOOT_ROUTING_URL?: string;
  readonly VITE_OSM_TILE_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
