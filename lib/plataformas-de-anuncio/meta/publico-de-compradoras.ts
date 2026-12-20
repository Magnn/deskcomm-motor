/**
 * O PÚBLICO DAS COMPRADORAS — quem já pagou, enviado à Meta como público personalizado (`ads_management`).
 *
 * Com ele a conta de anúncios ganha duas armas que não tinha: o PÚBLICO SEMELHANTE (gente parecida com quem já
 * comprou, o melhor ponto de partida de prospecção) e a EXCLUSÃO (não pagar para mostrar o anúncio de entrada a
 * quem já é cliente). Pedido do dono em 15/12/2026, depois da aprovação do app; 351 compradoras na operação real.
 *
 * ─── O que sai daqui ────────────────────────────────────────────────────────
 * Só o HASH SHA-256 do telefone (com o 55) e do e-mail, normalizados como a Meta pede — nunca o dado em claro.
 * Nada é gasto: criar público não veicula anúncio. Usar o público numa campanha é decisão de quem anuncia.
 *
 * ─── A ordem ────────────────────────────────────────────────────────────────
 * Acha o público pelo nome na conta padrão da organização; não achou, cria. Envia em lotes (a Meta junta repetidos).
 * A conta precisa ter aceitado os termos de público personalizado: sem isso a Meta recusa, e a tela leva ao aceite.
 */
import { createHash } from "node:crypto";

import { graphVersion } from "@/lib/graph-version";

const GRAPH = "https://graph.facebook.com";
const TETO_MS = 30_000;
const LOTE = 5_000;

export const NOME_DO_PUBLICO = "Compradoras (acassIA)";

const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex");

/** Telefone no formato da Meta (só dígitos, com o código do país). Sem código, assume Brasil. `null` = não é telefone. */
export function telefoneNormalizado(bruto: string | null | undefined): string | null {
  const d = (bruto ?? "").replace(/\D/g, "");
  if (/^55\d{10,11}$/.test(d)) return d;
  if (/^\d{10,11}$/.test(d)) return `55${d}`;
  if (/^\d{11,15}$/.test(d) && !d.startsWith("0")) return d;
  return null;
}

export function emailNormalizado(bruto: string | null | undefined): string | null {
  const e = (bruto ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

/** As linhas do público (`schema: [PHONE, EMAIL]`), em hash, sem repetidas e sem linha vazia. Pura. */
export function linhasDoPublico(contatos: readonly { telefone: string | null; email: string | null }[]): string[][] {
  const vistas = new Set<string>();
  const linhas: string[][] = [];
  for (const c of contatos) {
    const t = telefoneNormalizado(c.telefone);
    const e = emailNormalizado(c.email);
    if (!t && !e) continue;
    const linha = [t ? sha256(t) : "", e ? sha256(e) : ""];
    const chave = linha.join("|");
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    linhas.push(linha);
  }
  return linhas;
}

export class PublicoError extends Error {
  constructor(
    public readonly onde: string,
    public readonly detalhe: string,
    public readonly codigo: number | null,
    public readonly subcodigo: number | null,
  ) {
    super(`publico_${onde}: ${detalhe}`);
  }
  /** A conta ainda não aceitou os termos de público personalizado (a Meta manda o link no Gerenciador). */
  get faltamTermos(): boolean {
    return this.subcodigo === 1870090 || this.subcodigo === 1870034 || /terms|termos/i.test(this.detalhe);
  }
}

type Buscar = typeof fetch;

async function chamar<T>(buscar: Buscar, onde: string, caminho: string, parametros: Record<string, string>): Promise<T> {
  let res: Response;
  try {
    // Token no CORPO, nunca na URL (CLAUDE.md, anti-pattern 12). Leitura vai como POST com `method=GET`.
    res = await buscar(`${GRAPH}/${graphVersion()}/${caminho}`, {
      method: "POST",
      body: new URLSearchParams(parametros),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(TETO_MS),
    });
  } catch (err) {
    throw new PublicoError(onde, err instanceof Error ? err.message : String(err), null, null);
  }
  const texto = await res.text();
  let corpo: unknown = null;
  try {
    corpo = texto ? JSON.parse(texto) : null;
  } catch {
    corpo = null;
  }
  const erro = (corpo as { error?: { message?: string; code?: number; error_subcode?: number } } | null)?.error;
  if (!res.ok || erro) {
    throw new PublicoError(
      onde,
      erro?.message ?? texto.slice(0, 200),
      typeof erro?.code === "number" ? erro.code : null,
      typeof erro?.error_subcode === "number" ? erro.error_subcode : null,
    );
  }
  return corpo as T;
}

export interface ResultadoDoPublico {
  publicoId: string;
  criado: boolean;
  enviadas: number;
}

/** Acha o público pelo nome na conta (`act_…`); não achou, cria. */
async function garantirPublico(
  buscar: Buscar,
  token: string,
  conta: string,
  nome: string,
  descricao: string,
): Promise<{ publicoId: string; criado: boolean }> {
  const lista = await chamar<{ data?: { id: string; name?: string }[] }>(buscar, "leitura", `${conta}/customaudiences`, {
    method: "GET",
    fields: "id,name",
    limit: "200",
    access_token: token,
  });
  const achado = lista.data?.find((p) => p.name === nome)?.id ?? null;
  if (achado) return { publicoId: achado, criado: false };
  const novo = await chamar<{ id?: string }>(buscar, "criacao", `${conta}/customaudiences`, {
    name: nome,
    subtype: "CUSTOM",
    description: descricao,
    customer_file_source: "USER_PROVIDED_ONLY",
    access_token: token,
  });
  if (!novo.id) throw new PublicoError("criacao", "a Meta não devolveu o id do público", null, null);
  return { publicoId: novo.id, criado: true };
}

const contaDaMeta = (contaId: string) => `act_${contaId.replace(/^act_/, "")}`;

/**
 * Acha ou cria o público e SUBSTITUI a lista inteira pelas `linhas` (`/usersreplace`, uma sessão em lotes): quem
 * saiu da regra sai do público. É o que um público como "conversou e não comprou" precisa — por acréscimo, quem
 * comprou ficaria nele para sempre. Lista vazia não substitui nada (a Meta recusa sessão sem linha).
 */
export async function substituirPublico(
  token: string,
  contaId: string,
  publico: { nome: string; descricao: string },
  linhas: readonly string[][],
  buscar: Buscar = fetch,
): Promise<ResultadoDoPublico> {
  const { publicoId, criado } = await garantirPublico(buscar, token, contaDaMeta(contaId), publico.nome, publico.descricao);
  if (linhas.length === 0) return { publicoId, criado, enviadas: 0 };
  const sessao = Math.floor(Math.random() * 9_000_000_000) + 1_000_000_000;
  const lotes = Math.ceil(linhas.length / LOTE);
  for (let i = 0; i < lotes; i += 1) {
    await chamar(buscar, "envio", `${publicoId}/usersreplace`, {
      payload: JSON.stringify({ schema: ["PHONE", "EMAIL"], data: linhas.slice(i * LOTE, (i + 1) * LOTE) }),
      session: JSON.stringify({ session_id: sessao, batch_seq: i + 1, last_batch_flag: i === lotes - 1, estimated_num_total: linhas.length }),
      access_token: token,
    });
  }
  return { publicoId, criado, enviadas: linhas.length };
}
