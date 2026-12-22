/**
 * O VÍDEO DO CRIATIVO: o roteiro cena a cena do Estúdio vai ao produtor de vídeo da instalação (narração, vídeo de
 * banco por cena, legenda palavra a palavra e render), configurado por `GERADOR_DE_VIDEO_URL` e
 * `GERADOR_DE_VIDEO_TOKEN`. Sem endereço, o Estúdio entrega só texto e roteiro — nada quebra.
 */
import { motivoDaRecusaDeDestino } from "@/lib/automation/destinos-internos-autorizados";
import { env } from "@/lib/env";

export interface CenaDoVideo {
  texto: string;
  broll: string;
  destaque: string[];
  efeito: "gancho" | "batida" | "cta";
}

const PALAVRA = /[\p{L}\p{N}]+/gu;

/** O roteiro do Estúdio no formato do produtor. Pura. */
export function cenasDoRoteiro(
  roteiro: readonly { fala: string; na_tela: string; imagem: string; busca_do_video?: string }[],
): CenaDoVideo[] {
  return roteiro.map((c, i) => {
    const fala = c.fala.trim();
    const palavrasDaFala = new Set((fala.toLowerCase().match(PALAVRA) ?? []).filter((p) => p.length > 3));
    // A legenda destaca palavra que é dita: as do texto da tela que estão na fala; senão, a mais longa da fala.
    const daTela = (c.na_tela.match(PALAVRA) ?? []).filter((p) => palavrasDaFala.has(p.toLowerCase()));
    const maisLonga = [...palavrasDaFala].sort((a, b) => b.length - a.length)[0];
    return {
      texto: fala.slice(0, 200),
      // Roteiro gerado antes da busca em inglês existir: a descrição da imagem é a melhor pista que há.
      broll: (c.busca_do_video ?? c.imagem).trim().slice(0, 80) || "people city street",
      destaque: (daTela.length > 0 ? daTela : maisLonga ? [maisLonga] : []).slice(0, 2),
      efeito: i === 0 ? "gancho" : i === roteiro.length - 1 ? "cta" : "batida",
    };
  });
}

export const geradorDeVideoConfigurado = (): boolean => env.GERADOR_DE_VIDEO_URL.trim() !== "";

export class VideoIndisponivel extends Error {}
/** O produtor não tem o que foi pedido (404). */
class NaoEncontrado extends VideoIndisponivel {}

async function chamar<T>(caminho: string, corpo?: unknown): Promise<T> {
  const base = env.GERADOR_DE_VIDEO_URL.trim().replace(/\/+$/, "");
  if (!base) throw new VideoIndisponivel("O produtor de vídeo não está configurado nesta instalação.");
  const recusa = await motivoDaRecusaDeDestino(base, "instalacao");
  if (recusa) throw new VideoIndisponivel(`Endereço do produtor de vídeo recusado: ${recusa}`);
  const r = await fetch(`${base}${caminho}`, {
    method: corpo ? "POST" : "GET",
    headers: { Authorization: `Bearer ${env.GERADOR_DE_VIDEO_TOKEN.trim()}`, ...(corpo ? { "Content-Type": "application/json" } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const j = (await r.json().catch(() => ({}))) as { erro?: string } & T;
  if (r.status === 404) throw new NaoEncontrado(j.erro ?? "não encontrado");
  if (!r.ok) throw new VideoIndisponivel(j.erro ?? `O produtor de vídeo respondeu ${r.status}.`);
  return j;
}

export async function pedirVideo(e: { nome: string; marca: string; cta: string; proporcao: "9:16" | "1:1" | "4:5"; cenas: CenaDoVideo[] }): Promise<string> {
  const { id } = await chamar<{ id: string }>("/integracao/producoes", e);
  return id;
}

export interface EstadoDoVideo {
  pronto: boolean;
  falhou: boolean;
  etapa: string;
  erro: string | null;
  video: string | null;
  capa: string | null;
}

export async function lerVideo(producao: string): Promise<EstadoDoVideo> {
  const j = await chamar<{ etapa: string; status: string | null; erro: string | null; video: string | null; capa: string | null }>(
    `/integracao/producoes/${encodeURIComponent(producao)}`,
  );
  const base = env.GERADOR_DE_VIDEO_URL.trim().replace(/\/+$/, "");
  return {
    pronto: j.etapa === "pronto" && j.video !== null,
    falhou: j.etapa === "erro",
    etapa: j.status ?? j.etapa,
    erro: j.erro,
    video: j.video ? `${base}${j.video}` : null,
    capa: j.capa ? `${base}${j.capa}` : null,
  };
}

/**
 * O VÍDEO GRAVADO (fase 2 do Estúdio): o editor do produtor corta pausa, "ãh" e tomada errada e monta legenda, zoom e
 * efeitos. O arquivo (até 300 MB) vai do navegador DIRETO ao produtor, com um bilhete de uso único: o proxy deste app
 * só segura ~50 MB de corpo (`proxyClientMaxBodySize`). O id da edição nasce no bilhete, e é ele que fica guardado na
 * organização — o navegador não diz qual edição é de quem.
 */
export async function pedirBilheteDoGravado(e: { nome: string; cta: string; proporcao: "9:16" | "4:5" | "1:1" }): Promise<{ producao: string; envio: string }> {
  const j = await chamar<{ id: string; envio: string }>("/integracao/edicoes/bilhete", e);
  const base = env.GERADOR_DE_VIDEO_URL.trim().replace(/\/+$/, "");
  return { producao: j.id, envio: `${base}${j.envio}` };
}

export interface EstadoDaEdicao extends EstadoDoVideo {
  plano: { original: number; duracao: number; cortado: number; tomadasRefeitas: number } | null;
}

/** `null` enquanto o arquivo não chegou ao produtor (o bilhete existe, a edição ainda não). */
export async function lerEdicaoDoGravado(id: string): Promise<EstadoDaEdicao | null> {
  let j;
  try {
    j = await chamar<{ etapa: string; erro: string | null; plano: EstadoDaEdicao["plano"]; video: string | null; capa: string | null }>(
      `/integracao/edicoes/${encodeURIComponent(id)}`,
    );
  } catch (err) {
    if (err instanceof NaoEncontrado) return null;
    throw err;
  }
  const base = env.GERADOR_DE_VIDEO_URL.trim().replace(/\/+$/, "");
  return {
    pronto: j.etapa === "pronto" && j.video !== null,
    falhou: j.etapa === "erro",
    etapa: j.etapa,
    erro: j.erro,
    plano: j.plano,
    video: j.video ? `${base}${j.video}` : null,
    capa: j.capa ? `${base}${j.capa}` : null,
  };
}
