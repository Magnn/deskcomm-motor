import localFont from "next/font/local";

// As fontes moram em app/fontes (latin, .woff2 do Google Fonts): o build não as busca na rede. Em 04/12/2026 a
// busca no Google falhou na construção da imagem várias vezes e segurou o deploy.

// Note: next/font requires module-level constants; we expose all 4 pair vars
// at once. CSS swaps via --font-display / --font-body / --font-mono picker.

export const bricolage = localFont({
  src: "../../fontes/bricolage.woff2",
  weight: "200 800",
  display: "swap",
  variable: "--font-bricolage",
});

export const jakarta = localFont({
  src: "../../fontes/jakarta.woff2",
  weight: "200 800",
  display: "swap",
  variable: "--font-jakarta",
});

export const fraunces = localFont({
  src: "../../fontes/fraunces.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-fraunces",
});

export const manrope = localFont({
  src: "../../fontes/manrope.woff2",
  weight: "200 800",
  display: "swap",
  variable: "--font-manrope",
});

export const atkinson = localFont({
  src: [
    { path: "../../fontes/atkinson-normal-400.woff2", weight: "400", style: "normal" },
    { path: "../../fontes/atkinson-normal-700.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  variable: "--font-atkinson",
});

export const sourceSerif = localFont({
  src: "../../fontes/source-serif.woff2",
  weight: "200 900",
  display: "swap",
  variable: "--font-source-serif",
});

export const plexSans = localFont({
  src: "../../fontes/plex-sans.woff2",
  weight: "300 700",
  display: "swap",
  variable: "--font-plex-sans",
});

export const plexMono = localFont({
  src: [
    { path: "../../fontes/plex-mono-normal-400.woff2", weight: "400", style: "normal" },
    { path: "../../fontes/plex-mono-normal-500.woff2", weight: "500", style: "normal" },
  ],
  display: "swap",
  variable: "--font-plex-mono",
});

export const jetbrains = localFont({
  src: "../../fontes/jetbrains.woff2",
  weight: "100 800",
  display: "swap",
  variable: "--font-jetbrains",
});

export const allFontVariables = [
  bricolage.variable,
  jakarta.variable,
  fraunces.variable,
  manrope.variable,
  atkinson.variable,
  sourceSerif.variable,
  plexSans.variable,
  plexMono.variable,
  jetbrains.variable,
].join(" ");
