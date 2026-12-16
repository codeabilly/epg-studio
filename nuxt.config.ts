import tailwindcss from "@tailwindcss/vite";

export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: false },
  modules: ["@nuxtjs/better-auth"],
  auth: {
    redirects: {
      login: "/login",
      guest: "/sources",
      authenticated: "/sources",
      logout: "/login",
      sessionExpired: "/login",
    },
  },
  routeRules: {
    "/sources": { auth: "user" },
    "/sources/**": { auth: "user" },
    "/explorer": { auth: "user" },
    "/explorer/**": { auth: "user" },
    "/presets": { auth: "user" },
    "/presets/**": { auth: "user" },
    "/export": { auth: "user" },
    "/export/**": { auth: "user" },
    "/login": { auth: { only: "guest", redirectTo: "/sources" } },
  },
  devServer: {
    port: 3000,
    host: "127.0.0.1",
  },
  experimental: {
    checkOutdatedBuildInterval: false,
  },
  css: ["~/assets/css/main.css"],
  vite: {
    plugins: [
      tailwindcss() as never,
      {
        name: "noop-nostics-dev-reporter",
        apply: "serve",
        enforce: "pre",
        resolveId(id: string) {
          if (id === "nostics/reporters/dev") {
            return "\0virtual:nostics-noop-dev-reporter";
          }
        },
        load(id: string) {
          if (id === "\0virtual:nostics-noop-dev-reporter") {
            return "export function createDevReporter() { return () => {}; }";
          }
        },
      },
    ],
    optimizeDeps: {
      exclude: ["nostics/reporters/dev"],
    },
    server: {
      hmr: process.env.DISABLE_HMR === "true" ? false : undefined,
    },
  },
  nitro: {
    externals: {
      external: ["better-sqlite3"],
    },
  },
  app: {
    head: {
      htmlAttrs: { lang: "en" },
      title: "EPG Studio — XMLTV Parser & Channel Preset Builder",
      meta: [
        { charset: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        {
          name: "description",
          content:
            "Parse XMLTV EPG feeds into SQLite, build channel-based source presets, and export customized .xml and .xml.gz schedules.",
        },
        {
          property: "og:title",
          content: "EPG Studio — XMLTV Parser & Channel Preset Builder",
        },
        {
          property: "og:description",
          content:
            "Parse XMLTV EPG feeds into SQLite, build channel-based source presets, and export customized .xml and .xml.gz schedules.",
        },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      link: [
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        {
          rel: "preconnect",
          href: "https://fonts.gstatic.com",
          crossorigin: "",
        },
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..700;1,9..40,400..700&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap",
        },
      ],
      script: [
        {
          innerHTML:
            "(()=>{try{const s=localStorage.getItem('epg-theme');const d=s==='dark'||(!s&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch{}})();",
          tagPosition: "head",
        },
      ],
      bodyAttrs: {
        class:
          "bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 antialiased selection:bg-blue-600/15 selection:text-blue-700 dark:selection:text-blue-400",
      },
    },
  },
});
