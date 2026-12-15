/**
 * OS DEPOIMENTOS DA PÁGINA — os áudios que a agente coletou na conversa (`lib/contexto/depoimento-coletado.ts`)
 * aparecem nas páginas dos quizzes quando o dono os publica pela aba Depoimentos.
 *
 * Pedido do dono em 07/12/2026 (a etapa "avaliações e depoimentos" da comparação com a HighLevel). A cliente autorizou
 * mostrar o áudio "sem o nome dela, para outras pessoas que estão passando pelo mesmo" — por isso o nome na página é
 * sempre "Cliente", e quem publica é uma pessoa da empresa, ouvindo antes: o áudio pode trazer nome ou detalhe que
 * não deve ir para uma página aberta. Publicar copia o arquivo para o bucket público da área (`area-midia`); tirar
 * apaga a cópia. O áudio original continua na pasta de provas, que o agente usa no WhatsApp.
 *
 * Pura.
 */
import { z } from "zod";

/** Quantos depoimentos a página guarda (o mesmo teto de `depoimentos` em `config.ts`). */
export const MAX_DEPOIMENTOS_NA_PAGINA = 12;
/** O nome que a página mostra: a cliente autorizou sem o nome dela. */
export const NOME_NA_PAGINA = "Cliente";

/** `<org>/depoimentos/<arquivo>.<ogg|oga|mp3|m4a>` — sem `..`, sem barra no começo. */
export const caminhoDoAudioDaAreaSchema = z
  .string()
  .trim()
  .max(300)
  .regex(/^[0-9a-f-]{36}\/depoimentos\/[A-Za-z0-9_.-]+\.(?:ogg|oga|mp3|m4a)$/, "caminho de áudio inválido")
  .refine((c) => !c.includes(".."), "caminho de áudio inválido");

export interface AudioDoAgente {
  storage_path: string;
  descricao: string;
  assunto?: string;
}

export interface DepoimentoColetado {
  storage_path: string;
  assunto: string;
  texto: string;
}

/** Só os coletados na conversa (têm assunto e moram na pasta de provas da org); os cadastrados à mão ficam de fora. */
export function coletadosDosAgentes(orgId: string, listas: readonly (readonly AudioDoAgente[] | null | undefined)[]): DepoimentoColetado[] {
  const vistos = new Set<string>();
  const saida: DepoimentoColetado[] = [];
  for (const a of listas.flatMap((l) => l ?? [])) {
    if (!a.assunto || !a.storage_path.startsWith(`${orgId}/provas/coletados/`) || vistos.has(a.storage_path)) continue;
    vistos.add(a.storage_path);
    saida.push({ storage_path: a.storage_path, assunto: a.assunto, texto: textoDoDepoimento(a.descricao) });
  }
  return saida;
}

/** "(amor) cliente conta que o marido voltou" → "Contou que o marido voltou." — o ponto de partida do texto da página. */
export function textoDoDepoimento(descricao: string): string {
  const sem = descricao.replace(/^\([^)]*\)\s*/, "").replace(/^cliente\s+conta\s+que\s*/i, "").trim();
  if (!sem) return "";
  const frase = `Contou que ${sem}`;
  return /[.!?]$/.test(frase) ? frase : `${frase}.`;
}

/** Onde a cópia pública mora: o mesmo nome de arquivo, na pasta `depoimentos` da org. */
export function caminhoNaPagina(orgId: string, origem: string): string {
  return `${orgId}/depoimentos/${origem.split("/").pop()}`;
}

export interface DepoimentoDaPagina {
  nome: string;
  texto: string;
  cidade?: string;
  quiz?: "sinastria" | "prosperidade" | "caminhos" | "par" | "sombra";
  video?: string;
  audio?: string;
  /** A história que veio do "Aconteceu?" da área (`area_relatos`, 0987). */
  relato?: string;
}

/** O que identifica um depoimento publicado: o áudio ou a história. O cadastrado à mão não tem nenhum dos dois. */
const chaveDe = (d: DepoimentoDaPagina): string | undefined => d.audio ?? d.relato;

export type Publicacao = { ok: true; lista: DepoimentoDaPagina[] } | { ok: false; motivo: "cheia" };

/** Põe (ou atualiza) o depoimento do áudio — ou da história — na lista da página. */
export function comODepoimento(lista: readonly DepoimentoDaPagina[], novo: DepoimentoDaPagina & ({ audio: string } | { relato: string })): Publicacao {
  const chave = chaveDe(novo);
  const outros = lista.filter((d) => chaveDe(d) !== chave);
  if (outros.length >= MAX_DEPOIMENTOS_NA_PAGINA) return { ok: false, motivo: "cheia" };
  return { ok: true, lista: [...outros, novo] };
}

/** Tira pelo áudio ou pela história; os cadastrados à mão (sem nenhum dos dois) nunca saem por aqui. */
export function semODepoimento(lista: readonly DepoimentoDaPagina[], chave: string): DepoimentoDaPagina[] {
  return lista.filter((d) => chaveDe(d) !== chave);
}
