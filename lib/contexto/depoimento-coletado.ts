/**
 * DEPOIMENTO COLETADO — a cliente que teve resultado grava um áudio, autoriza, e o áudio passa a ser prova para quem
 * vive o mesmo assunto.
 *
 * Pedido do dono em 03/12/2026: "a cigana deve coletar depoimentos em áudio das clientes que quiserem gravar o áudio
 * com seus resultados, ela salva e etiqueta pra usar quando precisar". Até aqui os depoimentos eram três áudios de amor
 * cadastrados à mão, e saíam para todo mundo (uma viúva ouviu "o marido voltou para casa").
 *
 * Quem decide o que gravar é o código, não o modelo: a agente escreve `[[DEPOIMENTO: assunto | o que ela conta]]`
 * depois de a cliente mandar o áudio e dizer que pode mostrar. O código confere as duas coisas na conversa (um áudio
 * dela nas últimas horas e uma fala de autorização depois do pedido), copia o arquivo para a pasta de provas (a pasta
 * da conversa some no expurgo da LGPD) e acrescenta o áudio à lista do agente, com o assunto. A ficha da cliente
 * (`ficha-da-cliente.ts`) escolhe pela descrição, que leva o assunto. Sem áudio ou sem autorização, nada é gravado e a
 * marca sai do texto do mesmo jeito.
 */
import type pg from 'pg';

import { ASSUNTOS, type Assunto } from './ficha-da-cliente';

const MARCA = /\[\[\s*DEPOIMENTO\s*:\s*([^|\]]*?)\s*\|\s*([^\]]*?)\s*\]\]/gi;
/** Quantos áudios a lista do agente guarda; os mais antigos coletados saem primeiro (os cadastrados à mão ficam). */
export const MAX_DEPOIMENTOS = 30;
/** O áudio tem de ser recente: o depoimento é o que ela acabou de mandar, não um áudio antigo da conversa. */
const JANELA_MS = 6 * 60 * 60 * 1000;
/** A fala dela que autoriza mostrar o áudio. "sim" sozinho só vale porque a agente acabou de pedir. */
const AUTORIZA = /\b(sim|pode|claro|autorizo|com certeza|fique [àa] vontade|t[áa] bom|ok|pode sim|pode usar|pode mostrar|deixo)\b/i;
const NEGA = /\b(n[ãa]o|nem pensar|prefiro que n[ãa]o|melhor n[ãa]o)\b/i;

export interface MarcaDeDepoimento {
  assunto: Assunto;
  resumo: string;
}

export function marcaDeDepoimento(corpo: string): MarcaDeDepoimento | null {
  MARCA.lastIndex = 0;
  const m = MARCA.exec(corpo);
  if (!m) return null;
  const bruto = (m[1] ?? '').trim().toLowerCase();
  const assunto = ASSUNTOS.find((a) => a === bruto) ?? 'outro';
  const resumo = (m[2] ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  return resumo.length < 3 ? null : { assunto, resumo };
}

export function semAMarcaDeDepoimento(corpo: string): string {
  return corpo.replace(MARCA, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export interface FalaParaDepoimento {
  id: string;
  direction: string;
  type?: string | null;
  body?: string | null;
  media_mime?: string | null;
  media_storage_path?: string | null;
  sent_at: string;
}

export type Conferencia =
  | { ok: true; audio: FalaParaDepoimento; autorizacao: FalaParaDepoimento }
  | { ok: false; motivo: string };

/** O áudio dela e a autorização, lidos da conversa (da mais antiga para a mais nova). Pura. */
export function conferirDepoimento(falas: readonly FalaParaDepoimento[], agora: Date): Conferencia {
  const dela = falas.filter((f) => f.direction === 'inbound' && agora.getTime() - new Date(f.sent_at).getTime() <= JANELA_MS);
  const audio = [...dela].reverse().find((f) => (f.media_mime ?? '').startsWith('audio/') && (f.media_storage_path ?? '') !== '');
  if (!audio) return { ok: false, motivo: 'nenhum áudio dela nas últimas horas' };
  // A autorização é a fala de texto mais nova dela; antes ou depois do áudio, tanto faz (a ordem varia).
  const texto = [...dela].reverse().find((f) => !(f.media_mime ?? '').startsWith('audio/') && (f.body ?? '').trim() !== '');
  if (!texto || NEGA.test(texto.body ?? '') || !AUTORIZA.test(texto.body ?? '')) return { ok: false, motivo: 'ela não autorizou mostrar o áudio' };
  return { ok: true, audio, autorizacao: texto };
}

/** Pasta de provas, nome pelo id da mensagem: o replay do turno não duplica. */
export function destinoDoDepoimento(orgId: string, messageId: string): string {
  return `${orgId}/provas/coletados/${messageId}.ogg`;
}

export function descricaoDoDepoimento(m: MarcaDeDepoimento): string {
  return `(${m.assunto}) cliente conta que ${m.resumo.replace(/^cliente conta que\s*/i, '')}`.slice(0, 240);
}

/**
 * Acrescenta o áudio à lista do agente numa escrita só (sem ler-e-regravar a config inteira). Mesmo arquivo já na lista
 * = nada muda. Passou do teto, saem os coletados mais antigos.
 */
export async function gravarDepoimento(
  db: Pick<pg.Pool, 'query'>,
  e: { organizationId: string; agentId: string; storagePath: string; mime: string; descricao: string; assunto: Assunto; coleta: Record<string, string> },
): Promise<boolean> {
  const item = { storage_path: e.storagePath, mime: e.mime, descricao: e.descricao, assunto: e.assunto, coletado: e.coleta };
  const { rowCount } = await db.query(
    `update ai_agents a
        set config = jsonb_set(a.config, '{pricing,social_proof}', jsonb_build_object('audios', (
              with lista as (
                select x, ord from jsonb_array_elements(coalesce(a.config #> '{pricing,social_proof,audios}', '[]'::jsonb) || jsonb_build_array($3::jsonb)) with ordinality t(x, ord)
              ), corte as (
                select x, ord, row_number() over (order by (x ? 'coletado') desc, ord desc) as pos from lista
              )
              select coalesce(jsonb_agg(x order by ord), '[]'::jsonb) from corte
               where not (x ? 'coletado') or pos <= $4 - (select count(*) from lista where not (x ? 'coletado'))
            )), true),
            updated_at = now()
      where a.organization_id = $1 and a.id = $2 and a.config ? 'pricing'
        and not coalesce(a.config #> '{pricing,social_proof,audios}', '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('storage_path', $5::text))`,
    [e.organizationId, e.agentId, JSON.stringify(item), MAX_DEPOIMENTOS, e.storagePath],
  );
  return (rowCount ?? 0) > 0;
}

/**
 * Da marca ao áudio guardado: lê as falas recentes da conversa, confere áudio e autorização, copia o arquivo e grava.
 * Nunca lança: o depoimento não pode travar a mensagem que agradece. Devolve o que aconteceu, para o log.
 */
export async function guardarDepoimentoDaConversa(
  db: Pick<pg.Pool, 'query'>,
  e: {
    organizationId: string;
    agentId: string;
    conversationId: string;
    marca: MarcaDeDepoimento;
    copiar: (origem: string, destino: string) => Promise<boolean>;
    agora: Date;
  },
): Promise<{ gravado: boolean; motivo: string }> {
  try {
    const { rows } = await db.query<FalaParaDepoimento>(
      `select id, direction, type, body, media_mime, media_storage_path, coalesce(sent_at, created_at)::text as sent_at
         from messages
        where organization_id = $1 and conversation_id = $2 and created_at > now() - interval '6 hours'
        order by created_at`,
      [e.organizationId, e.conversationId],
    );
    const c = conferirDepoimento(rows, e.agora);
    if (!c.ok) return { gravado: false, motivo: c.motivo };
    const destino = destinoDoDepoimento(e.organizationId, c.audio.id);
    if (!(await e.copiar(c.audio.media_storage_path!, destino))) return { gravado: false, motivo: 'o áudio não copiou para a pasta de provas' };
    const gravado = await gravarDepoimento(db, {
      organizationId: e.organizationId,
      agentId: e.agentId,
      storagePath: destino,
      mime: (c.audio.media_mime ?? 'audio/ogg').split(';')[0]!.trim(),
      descricao: descricaoDoDepoimento(e.marca),
      assunto: e.marca.assunto,
      coleta: { conversation_id: e.conversationId, message_id: c.audio.id, autorizacao_message_id: c.autorizacao.id, em: e.agora.toISOString() },
    });
    return { gravado, motivo: gravado ? 'gravado' : 'já estava na lista' };
  } catch (err) {
    return { gravado: false, motivo: (err instanceof Error ? err.message : String(err)).slice(0, 160) };
  }
}
