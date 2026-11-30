/**
 * AS CONQUISTAS — a trilha de placas "A Voz", do faturamento acumulado da organização.
 *
 * O acumulado é o MESMO que o painel soma (comanda finalizada + cobrança do pagamento que continua de
 * pé, `lib/resultado/vendas-do-pagamento.ts`): estorno e chargeback saem, ajuste corrige. A data de cada
 * placa é a da venda que cruzou o marco, contada em ordem de pagamento. Como o acumulado é recalculado,
 * um estorno grande pode empurrar essa data para depois — é o número honesto, e a tela não promete o
 * contrário.
 */

export type TipoDoPremio = "fisico" | "digital" | "experiencia";
export interface Premio {
  tipo: TipoDoPremio;
  titulo: string;
  texto: string;
}

/** As cores do metal de cada placa: brilho, metal, sombra, gravação, veludo, moldura, luz da vitrine. */
export interface Material {
  m0: string;
  m1: string;
  m2: string;
  tinta: string;
  veludo: string;
  moldura: "preta" | "dourada" | "prateada" | "rose";
  luz: string;
  /** Gravação em metal escuro: a sombra da letra vai para cima. */
  escuro?: boolean;
}

export interface Nivel {
  chave: string;
  nome: string;
  /** O marco, em centavos. */
  centavos: number;
  marco: string;
  /** O que vem gravado em destaque na placa. */
  gravado: string;
  legenda: string;
  descricao: string;
  /** Tamanho relativo da peça na parede: as placas crescem a cada degrau. */
  escala: number;
  material: Material;
  premios: readonly Premio[];
}

const KIT_DIGITAL: Premio = {
  tipo: "digital",
  titulo: "Placa digital, certificado e Stories",
  texto: "A peça no painel, o certificado e a arte 1080×1920 prontos no dia.",
};

export const NIVEIS: readonly [Nivel, ...Nivel[]] = [
  {
    chave: "primeira-palavra",
    nome: "Primeira Palavra",
    centavos: 1,
    marco: "1ª venda",
    gravado: "1ª",
    legenda: "VENDA",
    descricao: "A primeira venda que o AcassIA fechou pela sua marca. É aqui que a voz começa.",
    escala: 3.5,
    material: { m0: "#f4f2ff", m1: "#c8c2f2", m2: "#8780cc", tinta: "#2a2363", veludo: "#1b1744", moldura: "preta", luz: "rgba(124,116,255,.38)" },
    premios: [KIT_DIGITAL],
  },
  {
    chave: "eco",
    nome: "Eco",
    centavos: 10_000_00,
    marco: "R$ 10 mil",
    gravado: "10 MIL",
    legenda: "EM VENDAS",
    descricao: "A sua marca passou de R$ 10 mil em vendas: o que você fala já volta em dinheiro.",
    escala: 3.7,
    material: { m0: "#f0c79c", m1: "#c38a5a", m2: "#7a4826", tinta: "#3a1f0c", veludo: "#151217", moldura: "preta", luz: "rgba(214,150,96,.34)" },
    premios: [{ tipo: "fisico", titulo: "Kit Eco", texto: "Pin de metal AcassIA e cartão de membro em metal com o nome da sua marca." }, KIT_DIGITAL],
  },
  {
    chave: "coro",
    nome: "Coro",
    centavos: 50_000_00,
    marco: "R$ 50 mil",
    gravado: "50 MIL",
    legenda: "EM VENDAS",
    descricao: "R$ 50 mil: já não é só você falando, é uma operação inteira vendendo junto.",
    escala: 3.9,
    material: { m0: "#ffffff", m1: "#ccd3da", m2: "#808b97", tinta: "#262c34", veludo: "#0f1729", moldura: "preta", luz: "rgba(210,222,238,.3)" },
    premios: [KIT_DIGITAL],
  },
  {
    chave: "ressonancia",
    nome: "Ressonância",
    centavos: 100_000_00,
    marco: "R$ 100 mil",
    gravado: "100 MIL",
    legenda: "EM VENDAS",
    descricao: "R$ 100 mil vendidos com o AcassIA. A primeira placa emoldurada, gravada com o nome da sua marca.",
    escala: 4.1,
    material: { m0: "#fff2c4", m1: "#e2bd5c", m2: "#916b1c", tinta: "#3a2905", veludo: "#0d0c10", moldura: "dourada", luz: "rgba(240,200,100,.36)" },
    premios: [
      { tipo: "fisico", titulo: "Placa emoldurada Ressonância", texto: "Moldura dourada, passe-partout de veludo, vidro e placa de metal gravada com o nome da sua marca." },
      { tipo: "fisico", titulo: "Carta assinada", texto: "Uma carta escrita para a sua marca, com os números da sua história até aqui." },
      KIT_DIGITAL,
    ],
  },
  {
    chave: "palco",
    nome: "Palco",
    centavos: 250_000_00,
    marco: "R$ 250 mil",
    gravado: "250 MIL",
    legenda: "EM VENDAS",
    descricao: "Um quarto de milhão. A sua marca subiu ao palco.",
    escala: 4.3,
    material: { m0: "#ffe6dc", m1: "#e0a593", m2: "#9a5b4c", tinta: "#3d1a12", veludo: "#1a1012", moldura: "rose", luz: "rgba(224,165,147,.36)" },
    premios: [
      { tipo: "fisico", titulo: "Placa emoldurada Palco", texto: "Moldura em ouro rosé, vidro e placa gravada com o nome da sua marca." },
      { tipo: "experiencia", titulo: "Sua história no AcassIA", texto: "O seu case contado no nosso conteúdo, se você quiser." },
      KIT_DIGITAL,
    ],
  },
  {
    chave: "arena",
    nome: "Arena",
    centavos: 500_000_00,
    marco: "R$ 500 mil",
    gravado: "500 MIL",
    legenda: "EM VENDAS",
    descricao: "Meio milhão em vendas. Poucas marcas chegam aqui.",
    escala: 4.5,
    material: { m0: "#ffffff", m1: "#d6dde8", m2: "#7d889a", tinta: "#1d2836", veludo: "#1b1e25", moldura: "prateada", luz: "rgba(200,214,236,.32)" },
    premios: [
      { tipo: "fisico", titulo: "Placa emoldurada Arena", texto: "Formato maior, moldura prateada e placa de platina escovada gravada." },
      { tipo: "experiencia", titulo: "Mentoria com o time AcassIA", texto: "Uma sessão para desenhar o próximo degrau da sua operação." },
      KIT_DIGITAL,
    ],
  },
  {
    chave: "sinfonia",
    nome: "Sinfonia",
    centavos: 1_000_000_00,
    marco: "R$ 1 milhão",
    gravado: "1 MI",
    legenda: "EM VENDAS",
    descricao: "R$ 1 milhão vendido com o AcassIA. A peça mais desejada da parede, em caixa de presente.",
    escala: 4.8,
    material: { m0: "#ffffff", m1: "#d9dcff", m2: "#9c90f0", tinta: "#211a6c", veludo: "#160f47", moldura: "prateada", luz: "rgba(140,128,255,.5)" },
    premios: [
      { tipo: "fisico", titulo: "Placa Sinfonia com cristal", texto: "Moldura prateada, vidro museológico e placa espelhada com cristal, em caixa de presente." },
      { tipo: "experiencia", titulo: "Encontro AcassIA", texto: "Convite para o encontro anual com as marcas de 7 dígitos." },
      KIT_DIGITAL,
    ],
  },
  {
    chave: "ovacao",
    nome: "Ovação",
    centavos: 5_000_000_00,
    marco: "R$ 5 milhões",
    gravado: "5 MI",
    legenda: "EM VENDAS",
    descricao: "R$ 5 milhões. O mercado inteiro já ouviu a sua marca.",
    escala: 5.1,
    material: { m0: "#5d6474", m1: "#2c3039", m2: "#0e1014", tinta: "#e3e8f0", veludo: "#08090c", moldura: "prateada", luz: "rgba(190,205,230,.3)", escuro: true },
    premios: [
      { tipo: "fisico", titulo: "Placa Ovação em obsidiana", texto: "Placa negra com gravação em prata, moldura prateada e carta dos fundadores." },
      { tipo: "experiencia", titulo: "Jantar com os fundadores", texto: "Para você e um sócio, com tudo pago." },
      KIT_DIGITAL,
    ],
  },
  {
    chave: "lenda",
    nome: "Lenda",
    centavos: 10_000_000_00,
    marco: "R$ 10 milhões",
    gravado: "10 MI",
    legenda: "EM VENDAS",
    descricao: "O topo da parede: R$ 10 milhões em vendas. Peça numerada, feita sob encomenda.",
    escala: 5.4,
    material: { m0: "#4a4754", m1: "#26242c", m2: "#0c0b0f", tinta: "#ecd283", veludo: "#09080b", moldura: "dourada", luz: "rgba(236,210,131,.32)", escuro: true },
    premios: [
      { tipo: "fisico", titulo: "Placa Lenda numerada", texto: "Placa negra com gravação em ouro, moldura dourada e número de série." },
      { tipo: "experiencia", titulo: "Viagem Lenda", texto: "Uma semana para você e um acompanhante, com tudo pago." },
      KIT_DIGITAL,
    ],
  },
];

export interface VendaParaConquista {
  total_cents: number;
  created_at: string;
}

export interface DegrauDaTrilha {
  chave: string;
  /** Quando a venda que cruzou o marco foi paga; `null` = ainda não chegou. */
  conquistadoEm: string | null;
}

export interface TrilhaDeConquistas {
  totalCentavos: number;
  degraus: DegrauDaTrilha[];
  /** O próximo degrau; `null` = a trilha inteira foi conquistada. */
  proxima: string | null;
  /** Onde a organização está na trilha, de 0 a 1 (entre os degraus, proporcional ao valor). */
  posicao: number;
}

/** A trilha a partir das vendas que continuam de pé. Pura. */
export function trilhaDeConquistas(vendas: readonly VendaParaConquista[]): TrilhaDeConquistas {
  const ordenadas = [...vendas].filter((v) => v.total_cents > 0).sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
  const conquistadoEm = new Map<string, string>();
  let acumulado = 0;
  let i = 0;
  for (const v of ordenadas) {
    acumulado += v.total_cents;
    for (let n = NIVEIS[i]; n && acumulado >= n.centavos; n = NIVEIS[++i]) conquistadoEm.set(n.chave, v.created_at);
  }
  const proxima = NIVEIS[i] ?? null;
  const anterior = NIVEIS[i - 1]?.centavos ?? 0;
  const fracao = proxima ? (acumulado - anterior) / (proxima.centavos - anterior) : 0;
  return {
    totalCentavos: acumulado,
    degraus: NIVEIS.map((n) => ({ chave: n.chave, conquistadoEm: conquistadoEm.get(n.chave) ?? null })),
    proxima: proxima?.chave ?? null,
    posicao: proxima ? Math.max(0, (i - 1 + fracao) / (NIVEIS.length - 1)) : 1,
  };
}

export function nivelPorChave(chave: string): Nivel | null {
  return NIVEIS.find((n) => n.chave === chave) ?? null;
}
