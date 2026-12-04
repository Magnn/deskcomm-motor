/** A serifa dos títulos da área do cliente; as classes que a usam estão em `_tema.ts`. */
import localFont from "next/font/local";

// As fontes moram em app/fontes (latin, .woff2 do Google Fonts): o build não as busca na rede. Em 04/12/2026 a
// busca no Google falhou na construção da imagem várias vezes e segurou o deploy.
export const serifDaArea = localFont({
  src: "../../fontes/fraunces.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-area-serif",
});
