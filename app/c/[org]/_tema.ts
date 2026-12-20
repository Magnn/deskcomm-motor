/**
 * A cara da área do cliente: uma noite estrelada no alto, papel marfim embaixo,
 * dourado nos detalhes e títulos com serifa. Mora aqui, num lugar só, para que
 * página, recibo, presente e as partes do navegador falem a mesma língua visual.
 *
 * A cor da empresa (`config.cor`) continua sendo a cor de AÇÃO — botões e
 * links. O resto da paleta é fixo de propósito: é o que faz a área parecer um
 * lugar, e não um formulário.
 *
 * A fonte (o Fraunces) é carregada em `_fonte.ts`, só pelas páginas do
 * servidor; aqui ficam apenas as classes, que as partes do navegador também usam.
 */
/** Títulos: a serifa, com a forma "macia" do Fraunces. */
export const SERIF = "font-[family-name:var(--font-area-serif)] [font-variation-settings:'SOFT'_100]";

/**
 * O fundo da página e a tinta do texto. A área inteira é NOITE (desde 20/10/2026): antes, o céu do topo era
 * noite e o resto era papel marfim com botão na cor da empresa, e as duas identidades brigavam na mesma tela.
 */
/** As mesmas noites fora da página: barra do celular (céu do topo) e abertura do app instalado (fundo). */
export const COR_DA_BARRA_DA_AREA = "#120d0e";
export const COR_DO_FUNDO_DA_AREA = "#0e0a0b";

// A letra própria da área (`_fonte.ts`): a do painel corta o zero ("R$ 13Ø,ØØ") — traço de tela técnica, não de
// uma área noturna. Sem a variável (rota que não carrega as fontes) cai na letra do painel.
export const PAGINA = "min-h-screen font-[family-name:var(--font-area-sans,inherit)] [font-feature-settings:normal] bg-[#0e0a0b] text-[#f6f0e4] selection:bg-[#e2c47a]/25 selection:text-[#fff7e3]";

/** O céu do topo: noite funda com um brilho da cor da empresa e estrelas. */
export const CEU =
  "relative overflow-hidden bg-[#120d0e] text-[#f6f0e4] " +
  "bg-[radial-gradient(1px_1px_at_12%_22%,rgba(255,255,255,0.75),transparent),radial-gradient(1px_1px_at_68%_14%,rgba(255,255,255,0.6),transparent),radial-gradient(1.5px_1.5px_at_84%_48%,rgba(240,214,150,0.8),transparent),radial-gradient(1px_1px_at_32%_64%,rgba(255,255,255,0.5),transparent),radial-gradient(1px_1px_at_52%_36%,rgba(255,255,255,0.45),transparent),radial-gradient(1.5px_1.5px_at_22%_86%,rgba(240,214,150,0.6),transparent),radial-gradient(1px_1px_at_92%_80%,rgba(255,255,255,0.5),transparent)]";

/** Cartão padrão: superfície lisa sobre a noite. O degradê e o dourado ficam para o que é especial (`CARTAO_NOTURNO`). */
export const CARTAO =
  "rounded-[20px] border border-white/[0.08] bg-[#1a1315] p-5 text-[#f6f0e4] shadow-[0_8px_24px_-16px_rgba(0,0,0,0.7)] sm:p-6";

/** Cartão escuro, para o que é especial (Círculo, Ano Pessoal). */
export const CARTAO_NOTURNO =
  "relative overflow-hidden rounded-[20px] border border-[#d5bc83]/30 bg-gradient-to-br from-[#2e1f22] via-[#211719] to-[#1a1315] p-5 text-[#f6f0e4] shadow-[0_18px_40px_-18px_rgba(14,10,11,0.7)] sm:p-6";

/** A linha dourada pequena acima de um título. */
export const SOBRETITULO = "text-[11px] font-semibold uppercase tracking-[0.22em] text-[#e2c47a]";
export const SOBRETITULO_NOTURNO = "text-[11px] font-semibold uppercase tracking-[0.22em] text-[#e2c47a]";

export const TEXTO_SUAVE = "text-[15px] leading-relaxed text-[#cdbfaa]";
export const DETALHE = "text-xs text-[#a8998a]";

export const CAMPO =
  "w-full rounded-2xl border border-white/15 bg-white/[0.05] px-4 py-3 text-base text-[#f6f0e4] placeholder:text-[#857869] outline-hidden transition focus:border-[#c9a54e] focus:bg-white/[0.08] focus:ring-4 focus:ring-[#c9a54e]/15";

/** Botão principal: pílula cheia, no dourado da ação (vai no `style`), com a letra da noite. */
export const BOTAO =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold text-[#1a1214] shadow-[0_10px_24px_-12px_rgba(201,165,78,0.55)] transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none motion-reduce:transition-none";

/** Botão secundário: contorno dourado sobre a noite. */
export const BOTAO_CONTORNO =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full border-2 bg-transparent px-6 text-[15px] font-semibold transition hover:bg-white/[0.06] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none";

/** A cor de AÇÃO da área: todo botão e link. A cor da empresa fica só no brilho do céu (`brilho`). */
export const OURO = "#c9a54e";
