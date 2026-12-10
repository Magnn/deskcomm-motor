/**
 * OS DADOS DE QUEM PAGOU, para a compra casar com a conta certa na plataforma de anúncios. Decisão do dono, 01/12/2026:
 * "quero nota 10; peça dos pagadores o e-mail e os dados que precisar".
 *
 * Medido no mesmo dia, na Compra do pixel (nota 5,6/10): telefone, país, estado e id externo em 100% dos eventos, nome
 * em 82%, sobrenome em 64%, nascimento em 9% e e-mail, cidade e CEP em 0%. A própria plataforma estima +31% na nota com
 * o e-mail e +13% com cada um de cidade e CEP. IP, navegador e clique só existem quando a venda nasce no site.
 *
 * Por isso: depois do pagamento confirmado, a agente pede numa mensagem só o que falta (e-mail, nascimento, cidade e
 * CEP) e grava com `registrar_dados_do_cliente`; a compra espera por eles até `ESPERA_PELOS_DADOS_MS`. Puro.
 */
import { identidadeDaResposta } from "./identidade-do-cliente";

/** Quanto a compra espera pelo e-mail antes de ir sem ele. A plataforma aceita até 7 dias; a otimização prefere cedo. */
// 02/12/2026: eram 90 min, e a compra só era conferida de novo no FIM da espera — dados que chegavam no minuto 5
// esperavam até o 90. O dono: "tá muito leso". Agora 30 min, conferindo de 5 em 5 (`proximaConferenciaDosDados`).
export const ESPERA_PELOS_DADOS_MS = 30 * 60 * 1000;
const CONFERENCIA_DOS_DADOS_MS = 5 * 60 * 1000;

/** Quando conferir de novo se os dados chegaram: daqui a 5 min, sem passar do fim da espera. Pura. */
export function proximaConferenciaDosDados(fimDaEspera: Date, agora: Date = new Date()): Date {
  return new Date(Math.min(fimDaEspera.getTime(), agora.getTime() + CONFERENCIA_DOS_DADOS_MS));
}

/** Até quantos dias depois do pagamento a agente ainda pede os dados. */
export const DIAS_PARA_PEDIR = 3;

const UFS = new Set("ac al ap am ba ce df es go ma mt ms mg pa pb pr pe pi rj rn rs ro rr sc sp se to".split(" "));

export interface DadosDoCliente {
  /** Nome e sobrenome, só letras. */
  nome?: string;
  email?: string;
  /** AAAA-MM-DD */
  nascimento?: string;
  cidade?: string;
  /** Sigla, minúscula. */
  uf?: string;
  /** Só os 8 dígitos. */
  cep?: string;
}

export type DadoQueFalta = "nome" | "email" | "nascimento" | "cidade" | "cep";

const ROTULO: Record<DadoQueFalta, string> = {
  nome: "nome completo",
  email: "e-mail",
  nascimento: "data de nascimento",
  cidade: "cidade e estado",
  cep: "CEP",
};

const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

/**
 * O que a agente mandou, validado campo a campo. Campo inválido é descartado e nomeado em `recusados`: dado errado na
 * plataforma é pior que dado nenhum.
 */
export function dadosValidos(raw: unknown, hoje: Date = new Date()): { dados: DadosDoCliente; recusados: string[] } {
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const dados: DadosDoCliente = {};
  const recusados: string[] = [];

  const nome = texto(r.nome);
  if (nome) {
    const limpo = nome.replace(/[^\p{L}\s'-]/gu, " ").replace(/\s+/g, " ").trim();
    // Sobrenome é o que falta na compra (medido em 10/12/2026: 33% das compras com sobrenome): uma palavra só não serve.
    if (limpo.split(" ").filter((p) => p.length >= 2).length >= 2 && limpo.length <= 80) dados.nome = limpo;
    else recusados.push("nome");
  }
  const email = texto(r.email)?.toLowerCase();
  if (email) {
    if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email)) dados.email = email;
    else recusados.push("email");
  }
  const nascimento = texto(r.nascimento);
  if (nascimento) {
    const lida = identidadeDaResposta(nascimento, hoje).nascimento;
    if (lida) dados.nascimento = lida;
    else recusados.push("nascimento");
  }
  const cidade = texto(r.cidade);
  if (cidade) {
    const limpa = cidade.replace(/[^\p{L}\s'-]/gu, " ").replace(/\s+/g, " ").trim();
    if (limpa.length >= 2 && limpa.length <= 60) dados.cidade = limpa;
    else recusados.push("cidade");
  }
  const uf = texto(r.uf)?.toLowerCase();
  if (uf) {
    if (UFS.has(uf)) dados.uf = uf;
    else recusados.push("uf");
  }
  const cep = texto(r.cep)?.replace(/\D/g, "");
  if (cep !== undefined) {
    if (cep.length === 8) dados.cep = cep;
    else recusados.push("cep");
  }
  return { dados, recusados };
}

/** O que ainda falta, na ordem em que se pede. */
export function dadosQueFaltam(c: {
  /** Quando informado e sem sobrenome, o nome completo entra no pedido. Ausente = não se sabe, não pede. */
  sobrenome?: string | null;
  email?: string | null;
  nascimento?: string | null;
  cidade?: string | null;
  cep?: string | null;
}): DadoQueFalta[] {
  const falta: DadoQueFalta[] = [];
  if (c.sobrenome === null) falta.push("nome");
  if (!c.email) falta.push("email");
  if (!c.nascimento) falta.push("nascimento");
  if (!c.cidade) falta.push("cidade");
  if (!c.cep) falta.push("cep");
  return falta;
}

/** A agente já pediu os dados nesta conversa (alguma fala nossa com "e-mail" ou "CEP"). */
export const jaPediuOsDados = (saidas: readonly (string | null | undefined)[]): boolean =>
  saidas.some((s) => /\be-?mail\b|\bcep\b|cadastro completo/i.test(s ?? ""));

/**
 * O PEDIDO SAI PELO CÓDIGO, não pelo juízo do modelo. Medido em 02/12/2026: de 29 vendas desde #680, a agente pediu os
 * dados em ZERO — a instrução "depois de seguir a entrega" nunca chegava, porque a entrega não acaba. Agora o parágrafo
 * vai anexado ao fim da primeira resposta depois da compra que não cobra nada (mesmo desenho do link da área). Puro.
 */
export function paragrafoDoPedidoDosDados(falta: readonly DadoQueFalta[]): string {
  const lista = falta.map((f) => ROTULO[f]);
  const itens = lista.length > 1 ? `${lista.slice(0, -1).join(", ")} e ${lista[lista.length - 1]}` : lista[0];
  return `Pra deixar o seu cadastro completo e te mandar o registro do que você comprou, me passa aqui, por favor: ${itens}.`;
}

/** O bloco do turno: o que fazer com os dados, depois do pagamento confirmado. '' quando não é a hora. */
export function blocoDosDadosDoCliente(falta: readonly DadoQueFalta[], jaPediu: boolean): string {
  if (falta.length === 0) return "";
  const lista = falta.map((f) => ROTULO[f]).join(", ");
  return [
    "",
    "",
    "DADOS DE QUEM PAGOU (VALE ABAIXO DO CUIDADO E DA ENTREGA)",
    jaPediu
      ? `- Você já pediu os dados dela. Se ela mandou agora algum (${lista}), chame registrar_dados_do_cliente com o que ela escreveu, sem comentar. Não peça de novo.`
      : `- Ela já pagou. O pedido do que falta (${lista}) vai anexado pelo sistema no fim da sua resposta: NÃO peça você, nem repita. Se ela não quiser passar, tudo bem: não insista.`,
    "- Quando ela mandar, chame registrar_dados_do_cliente com exatamente o que ela escreveu (nada inventado, nada completado por você) e siga a conversa.",
  ].join("\n");
}

/**
 * A compra espera pelos dados? Devolve quando tentar de novo, ou `null` para enviar já. Só espera quem ainda não tem
 * e-mail, e só até `ESPERA_PELOS_DADOS_MS` depois da venda.
 */
export function esperarPelosDados(identidade: { email?: string | null }, ocorridaEm: Date, agora: Date = new Date()): Date | null {
  if (identidade.email) return null;
  const fim = ocorridaEm.getTime() + ESPERA_PELOS_DADOS_MS;
  return agora.getTime() < fim ? new Date(fim) : null;
}

/** Cidade no formato da plataforma: minúsculas, sem acento, só letras. "São José dos Campos" → "saojosedoscampos". */
export const cidadeParaAPlataforma = (cidade: string): string =>
  cidade.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
