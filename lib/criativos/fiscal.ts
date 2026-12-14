/**
 * O FISCAL DA META: confere um texto de anúncio contra as regras que mais derrubam conta, ANTES de publicar.
 *
 * Medido entre 29/11 e 06/12/2026 numa instalação: cinco Business Managers desativados, e com eles os números de
 * WhatsApp que atendiam. A Meta não diz qual anúncio pesou; o que se sabe são as regras publicadas que mais derrubam
 * anúncio de serviço pessoal (esotérico, saúde, renda, relacionamento) — e elas valem para qualquer mercado:
 *  - atributo pessoal: o anúncio não pode afirmar ou insinuar o que a pessoa É ou SENTE ("você está sozinha?");
 *  - resultado garantido, prazo de resultado, cura, antes e depois, dinheiro fácil;
 *  - isca de clique e urgência falsa (aviso, não bloqueio).
 *
 * `bloqueia` = reescrever antes de publicar. `aviso` = pode publicar, mas sabendo. Puro; quem chama decide o que
 * fazer com os achados — o gerador devolve ao modelo para reescrever e mostra o que sobrar na tela.
 */
export type Gravidade = "bloqueia" | "aviso";

export interface Achado {
  regra: string;
  gravidade: Gravidade;
  trecho: string;
  porque: string;
  comoReescrever: string;
}

interface Regra {
  id: string;
  gravidade: Gravidade;
  padrao: RegExp;
  porque: string;
  comoReescrever: string;
}

const REGRAS: readonly Regra[] = [
  {
    id: "atributo_pessoal",
    gravidade: "bloqueia",
    padrao:
      /\bvoc[eê]\s+(?:est[aá]|[eé]|anda|vive|se\s+sente|sofre|ficou|continua)\s+(?:muito\s+|t[aã]o\s+)?(?:sozinh[ao]|solteir[ao]|divorciad[ao]|tra[ií]d[ao]|abandonad[ao]|deprimid[ao]|depress\w*|ansios[ao]|triste|sofrendo|desesperad[ao]|endividad[ao]|falid[ao]|gord[ao]|acima\s+do\s+peso|doente|careca|infeliz|carente)/i,
    porque: "A Meta proíbe afirmar ou insinuar o que a pessoa é ou sente (atributo pessoal).",
    comoReescrever: "Fale da situação em terceira pessoa ou da solução: \"Para quem quer entender o que mudou na relação\".",
  },
  {
    id: "resultado_garantido",
    gravidade: "bloqueia",
    padrao: /\b(?:garantid[oa]s?|garantimos|garanto|100\s?%|infal[ií]vel|resultado\s+certo|sem\s+falhar|funciona\s+sempre|com\s+certeza\s+absoluta)\b/i,
    porque: "Promessa de resultado garantido é das causas mais comuns de reprovação e de denúncia.",
    comoReescrever: "Prometa o que você entrega (a leitura, o método, o atendimento), não o resultado na vida da pessoa.",
  },
  {
    id: "prazo_de_resultado",
    gravidade: "bloqueia",
    padrao: /\b(?:em|at[eé])\s+(?:\d+|um|uma|dois|duas|tr[eê]s|sete|poucos?|poucas)\s+(?:dias?|horas?|semanas?|minutos?)\b[^.!?\n]{0,40}\b(?:volt\p{L}+|emagre\p{L}+|perd\p{L}+|cur\p{L}+|ganh\p{L}+|resolv\p{L}+|mud\p{L}+)|\b(?:volt\p{L}+|emagre\p{L}+|perd\p{L}+|cur\p{L}+|ganh\p{L}+|resolv\p{L}+)\b[^.!?\n]{0,40}\b(?:em|at[eé])\s+(?:\d+|um|uma|dois|duas|tr[eê]s|sete|poucos?|poucas)\s+(?:dias?|horas?|semanas?)\b/iu,
    porque: "Prazo para um resultado na vida da pessoa (voltar, emagrecer, curar, ganhar) conta como promessa irreal.",
    comoReescrever: "Use o prazo da entrega (\"a leitura chega no mesmo dia\"), nunca o do resultado.",
  },
  {
    id: "cura_e_saude",
    gravidade: "bloqueia",
    padrao: /\b(?:cura|curar|curou|cur[ae]\s+a|elimina\s+(?:a\s+)?(?:doen[cç]a|ansiedade|depress[aã]o|dor)|tratamento\s+(?:para|contra)|substitui\s+(?:o\s+)?(?:m[eé]dico|rem[eé]dio))\b/i,
    porque: "Alegação de cura ou tratamento é proibida fora de anunciante de saúde autorizado.",
    comoReescrever: "Fale de acolhimento, clareza ou bem-estar, sem prometer cura.",
  },
  {
    id: "antes_e_depois",
    gravidade: "bloqueia",
    padrao: /\bantes\s+e\s+depois\b/i,
    porque: "Antes e depois é vetado em saúde, corpo e aparência, e mal visto nos demais.",
    comoReescrever: "Mostre o processo ou um depoimento sobre a experiência, não a comparação.",
  },
  {
    id: "dinheiro_facil",
    gravidade: "bloqueia",
    padrao: /\b(?:dinheiro\s+f[aá]cil|fique\s+rico|ficar\s+rico|renda\s+garantida|ganhe\s+R\$\s?\d+|lucro\s+garantido|sem\s+trabalhar)\b/i,
    porque: "Promessa de ganho fácil é classificada como golpe pela Meta.",
    comoReescrever: "Fale do que a pessoa aprende ou recebe, sem valor de ganho.",
  },
  {
    id: "amarracao",
    gravidade: "bloqueia",
    padrao: /\b(?:amarra[cç][aã]o|amarrar|fa(?:z|zer|ço)\s+(?:ele|ela|a\s+pessoa)\s+voltar|traz(?:er)?\s+(?:ele|ela|a\s+pessoa|o\s+amor)\s+de\s+volta)\b/i,
    porque: "Controlar a vontade de outra pessoa é o tipo de promessa esotérica que a Meta mais derruba.",
    comoReescrever: "Fale de entender a relação, de clareza sobre o que está acontecendo, de caminho.",
  },
  {
    id: "isca_de_clique",
    gravidade: "aviso",
    padrao: /\b(?:voc[eê]\s+n[aã]o\s+vai\s+acreditar|chocante|segredo\s+que\s+(?:ningu[eé]m|eles)|m[eé]dicos\s+odeiam)\b/i,
    porque: "Isca de clique derruba a qualidade do anúncio e pode ser reprovada.",
    comoReescrever: "Troque o mistério vazio por uma promessa concreta do que a pessoa vai ver.",
  },
  {
    id: "urgencia_falsa",
    gravidade: "aviso",
    padrao: /\b(?:s[oó]\s+hoje|[uú]ltimas?\s+(?:vagas|horas|unidades)|acaba\s+(?:hoje|em\s+\d+)|corre\s+que)\b/i,
    porque: "Urgência que não é verdade vira denúncia; se for verdade, tudo bem.",
    comoReescrever: "Só use prazo que existe de fato.",
  },
];

/** Os achados do fiscal num texto. Cada regra aparece no máximo uma vez. */
export function fiscalizar(texto: string): Achado[] {
  const achados: Achado[] = [];
  for (const r of REGRAS) {
    const m = r.padrao.exec(texto);
    if (m) achados.push({ regra: r.id, gravidade: r.gravidade, trecho: m[0].trim(), porque: r.porque, comoReescrever: r.comoReescrever });
  }
  return achados;
}

/** As regras escritas para o prompt do gerador: o modelo já escreve dentro delas. */
export function regrasParaOPrompt(): string {
  return REGRAS.map((r) => `- ${r.gravidade === "bloqueia" ? "PROIBIDO" : "EVITE"} (${r.id}): ${r.porque} Como fazer: ${r.comoReescrever}`).join("\n");
}
