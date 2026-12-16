/** A serifa dos títulos e a letra do texto da área do cliente; as classes que a usam estão em `_tema.ts`. */
import localFont from "next/font/local";

// As fontes moram em app/fontes (latin, .woff2 do Google Fonts): o build não as busca na rede. Em 04/12/2026 a
// busca no Google falhou na construção da imagem várias vezes e segurou o deploy.
const serif = localFont({
  src: "../../fontes/fraunces.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-area-serif",
});

// A letra do texto: o Atkinson do painel corta o zero no próprio desenho ("R$ 13Ø,ØØ"), cara de tela técnica.
const sans = localFont({
  src: "../../fontes/jakarta.woff2",
  weight: "200 800",
  display: "swap",
  variable: "--font-area-sans",
});

/** As duas fontes da área, para o `className` do `<main>`; as classes que as usam estão em `_tema.ts`. */
export const fontesDaArea = { variable: `${serif.variable} ${sans.variable}` };
