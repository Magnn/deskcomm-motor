/** A letra dos títulos e a do texto da área do cliente; as classes que as usam estão em `_tema.ts`. */
import localFont from "next/font/local";

// As fontes moram em app/fontes (latin, .woff2 do Google Fonts): o build não as busca na rede. Em 04/12/2026 a
// busca no Google falhou na construção da imagem várias vezes e segurou o deploy.
//
// A MARCA (20/12/2026): IM Fell English, a letra das gráficas antigas, da mesma família de tipos dos baralhos
// impressos. Tem um peso só, então `_tema.ts` desliga o negrito falso (`font-synthesis`).
const serif = localFont({
  src: [
    { path: "../../fontes/im-fell.woff2", weight: "400", style: "normal" },
    { path: "../../fontes/im-fell-italico.woff2", weight: "400", style: "italic" },
  ],
  display: "swap",
  variable: "--font-area-serif",
});

// O texto: Hanken Grotesk, clara no celular e de zero sem corte (o Atkinson do painel corta: "R$ 13Ø,ØØ").
const sans = localFont({
  src: "../../fontes/hanken.woff2",
  weight: "300 800",
  display: "swap",
  variable: "--font-area-sans",
});

/** As duas fontes da área, para o `className` do `<main>`; as classes que as usam estão em `_tema.ts`. */
export const fontesDaArea = { variable: `${serif.variable} ${sans.variable}` };
