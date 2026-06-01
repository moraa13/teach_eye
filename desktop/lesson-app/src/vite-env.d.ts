/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_TEACHEYE_DEBUG?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
