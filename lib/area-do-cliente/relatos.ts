/**
 * "ACONTECEU?" — dias depois de comprar, a área pergunta se o trabalho deu resultado (migration 0987).
 *
 * Pedido do dono em 15/12/2026: elevar o app e pôr depoimento real perto da compra. A coleta pela conversa
 * (`lib/contexto/depoimento-coletado.ts`) não trouxe nenhum desde 03/12; aqui ela responde em um toque, na hora em
 * que o resultado aparece. "Sim" abre uma frase e a autorização de mostrar sem o nome; "Ainda não" leva à conversa.
 * Quem publica é a empresa (aba Depoimentos) — a tela nunca publica sozinha.
 *
 * Pura.
 */
import type { Compra } from "./dados";

/** A pergunta só aparece depois de o trabalho ter tempo de agir… */
export const DIAS_ANTES_DE_PERGUNTAR = 7;
/** …e some quando a compra ficou longe demais para a resposta dizer alguma coisa. */
export const DIAS_DEPOIS_NAO_PERGUNTA = 60;
/** Compra pequena (a pergunta avulsa de poucos reais) não é trabalho: não pergunta. */
export const VALOR_MINIMO_CENTS = 2000;
export const TEXTO_MINIMO = 3;
export const TEXTO_MAXIMO = 400;
/** A prova social do Hoje só aparece com número que diga alguma coisa. */
export const MINIMO_PARA_MOSTRAR_BUSCAS = 20;

const DIA_MS = 24 * 60 * 60 * 1000;

/** A compra a perguntar agora: a mais recente na janela, ainda sem resposta; `null` = nenhuma. */
export function compraParaPerguntar(compras: readonly Compra[], respondidas: ReadonlySet<string>, agora: Date): Compra | null {
  const candidatas = compras.filter((c) => {
    if (c.estornada || !c.produto || c.valor_cents < VALOR_MINIMO_CENTS || respondidas.has(c.id)) return false;
    const dias = (agora.getTime() - new Date(c.quando).getTime()) / DIA_MS;
    return dias >= DIAS_ANTES_DE_PERGUNTAR && dias <= DIAS_DEPOIS_NAO_PERGUNTA;
  });
  return candidatas.sort((a, b) => (a.quando < b.quando ? 1 : -1))[0] ?? null;
}

export interface RespostaDoRelato {
  compraId: string;
  aconteceu: boolean;
  texto: string | null;
  podeMostrar: boolean;
}

/** O corpo da resposta, conferido. "Ainda não" nunca leva texto nem autorização. */
export function respostaValida(bruto: unknown): RespostaDoRelato | null {
  if (!bruto || typeof bruto !== "object") return null;
  const b = bruto as Record<string, unknown>;
  if (typeof b.compra_id !== "string" || !/^[0-9a-f-]{36}$/i.test(b.compra_id) || typeof b.aconteceu !== "boolean") return null;
  if (!b.aconteceu) return { compraId: b.compra_id, aconteceu: false, texto: null, podeMostrar: false };
  const texto = typeof b.texto === "string" ? b.texto.replace(/\s+/g, " ").trim() : "";
  if (texto && (texto.length < TEXTO_MINIMO || texto.length > TEXTO_MAXIMO)) return null;
  return { compraId: b.compra_id, aconteceu: true, texto: texto || null, podeMostrar: !!texto && b.pode_mostrar === true };
}

/** A meia-noite do dia `AAAA-MM-DD` no fuso da empresa, como instante. Para "quantos hoje". */
export function inicioDoDiaNoFuso(dia: string, fuso: string): Date {
  const palpite = new Date(`${dia}T00:00:00Z`);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: fuso, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(palpite)
      .map((x) => [x.type, x.value]),
  );
  const comoParede = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  return new Date(palpite.getTime() - (comoParede - palpite.getTime()));
}
