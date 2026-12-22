/**
 * Template de disclosure "assistente virtual" versionado com carga por ponteiro (F4-05;
 * blueprint 5.7 — disclosure by design; CLAUDE.md regra dura nº 10). ESPELHA o padrão de
 * `promise/table.ts`: conteúdo em `disclosure_template_versions` (imutável — trigger no
 * banco veta UPDATE; mudança = versão nova); ponteiro ativo em
 * `disclosure_template_pointers`; trocar versão/rollback = mover o ponteiro, sem restart.
 *
 * O template é por ORG e carregado de fonte confiável (organization_id do contexto do turno,
 * nunca do body — regra dura nº 1). Sem ponteiro = org não configurou disclosure (o gate
 * vira no-op) — opt-in por publicar um template.
 */
import type pg from 'pg';
import type { Queryable } from '../../queue/queue';
import { numeroDeFora } from '@/lib/preco/preco-internacional';

/** Modo do gate quando a 1ª mensagem sai sem disclosure (knob, DISCLOSURE_MODE). */
export type DisclosureMode = 'inject' | 'veto';

export interface LoadedDisclosureTemplate {
  /** texto pt-br do disclosure (injetado no modo inject, exigido do modelo no modo veto). */
  body: string;
  /** versão ativa no momento da carga (auditoria/telemetria). */
  versionId: string;
  /**
   * A quem o aviso se aplica — `organizations.settings.aviso_de_ia.escopo`. 'todos' (padrão,
   * o comportamento de sempre: o 1º envio a cada contato) ou 'fora_do_brasil' (22/12/2026): só
   * número de DDI diferente de 55, que é quem a lei da UE (AI Act, art. 50) e a de Nova York
   * alcançam — o mesmo aviso dito a todo mundo seria uma decisão comercial que a org não tomou.
   */
  escopo: EscopoDoAviso;
  /** quando o ponteiro foi movido pela última vez: o texto em vigor está no ar desde aqui. */
  desde: Date;
}

export type EscopoDoAviso = 'todos' | 'fora_do_brasil';

/** Publica uma versão nova (imutável desde o INSERT — o trigger do banco veta UPDATE). */
export async function insertDisclosureTemplateVersion(
  db: pg.Pool,
  input: { tenantId: string; body: string },
): Promise<{ id: string }> {
  const body = input.body.trim();
  if (body.length === 0) throw new Error('template de disclosure vazio: informe o texto do disclosure');
  const { rows } = await db.query<{ id: string }>(
    `insert into disclosure_template_versions (organization_id, body) values ($1, $2) returning id`,
    [input.tenantId, body],
  );
  const row = rows[0];
  if (row === undefined) throw new Error('insert em disclosure_template_versions não devolveu linha');
  return row;
}

/**
 * Move o ponteiro da org para uma versão — é O deploy e O rollback (sem restart). A
 * org vem DA VERSÃO no próprio SQL (fonte confiável): apontar para versão de outra org
 * é impossível por construção.
 */
export async function setDisclosureTemplatePointer(
  db: pg.Pool,
  input: { tenantId: string; versionId: string },
): Promise<void> {
  const { rowCount } = await db.query(
    `insert into disclosure_template_pointers (organization_id, version_id)
     select v.organization_id, v.id
     from disclosure_template_versions v
     where v.id = $1 and v.organization_id = $2
     on conflict (organization_id) do update
       set version_id = excluded.version_id, updated_at = now()`,
    [input.versionId, input.tenantId],
  );
  if (rowCount === 0) {
    throw new Error('versão de template de disclosure não encontrada para a org — ponteiro não movido');
  }
}

/**
 * Resolve o ponteiro da org. Chamada sob o lock de cada tentativa de envio (sem cache de
 * processo): ponteiro movido = próxima tentativa já vê a versão nova. Sem ponteiro → null
 * (org não configurou disclosure; o gate vira no-op).
 */
export async function loadDisclosureTemplate(db: Queryable, tenantId: string): Promise<LoadedDisclosureTemplate | null> {
  const { rows } = await db.query<{ version_id: string; body: string; desde: Date; escopo: string | null }>(
    `select v.id as version_id, v.body, p.updated_at as desde,
            o.settings -> 'aviso_de_ia' ->> 'escopo' as escopo
     from disclosure_template_pointers p
     join disclosure_template_versions v on v.id = p.version_id
     join organizations o on o.id = p.organization_id
     where p.organization_id = $1`,
    [tenantId],
  );
  const row = rows[0];
  if (row === undefined) return null;
  return {
    body: row.body,
    versionId: row.version_id,
    escopo: row.escopo === 'fora_do_brasil' ? 'fora_do_brasil' : 'todos',
    desde: row.desde,
  };
}

/**
 * O aviso é devido NESTA mensagem, no escopo 'fora_do_brasil'? Só para número de fora, e só
 * enquanto o TEXTO do aviso não chegou a ele desde que entrou no ar — assim quem já conversava
 * antes de a org ligar o aviso também o recebe, uma vez. Conta o texto entregue, não os envios:
 * um template da Meta (que não pode ser emendado) não gasta a vez de ninguém. Pura.
 */
export function avisoForaDoBrasilDevido(telefone: string | null | undefined, jaRecebeu: boolean): boolean {
  return numeroDeFora(telefone) && !jaRecebeu;
}

/**
 * A leitura de `avisoForaDoBrasilDevido`: telefone do contato e se alguma mensagem enviada a ele
 * desde `aviso.desde` já contém o texto (mesma normalização de `bodyContainsDisclosure`). Org e
 * contato de fonte confiável (o turno). Se o texto chegou partido (nota de voz longa), o aviso
 * sai de novo — a direção segura. No escopo 'todos' segue o "1º envio aceito" de sempre.
 */
export async function avisoDevidoAoContato(
  db: Queryable,
  tenantId: string,
  contactId: string,
  aviso: LoadedDisclosureTemplate,
): Promise<boolean> {
  if (aviso.escopo === 'todos') return (await countPriorAcceptedSends(db, tenantId, contactId)) === 0;
  // shortcut: contato sem telefone (Messenger, Instagram) não recebe o aviso — o país vem só do
  // DDI; quando o contato tiver país próprio, ler dele.
  const { rows } = await db.query<{ phone_number: string | null }>(
    'select phone_number from contacts where organization_id = $1 and id = $2',
    [tenantId, contactId],
  );
  const telefone = rows[0]?.phone_number ?? null;
  if (!numeroDeFora(telefone)) return false;
  const recebeu = await db.query<{ ja: boolean }>(
    `select exists (
       select 1 from messages
       where organization_id = $1 and contact_id = $2 and direction = 'outbound' and created_at >= $3
         and strpos(regexp_replace(lower(body), '\\s+', ' ', 'g'), $4) > 0
     ) as ja`,
    [tenantId, contactId, aviso.desde, normalize(aviso.body)],
  );
  return avisoForaDoBrasilDevido(telefone, recebeu.rows[0]?.ja === true);
}

/**
 * "PRIMEIRO outbound ao contato": conta envios `accepted` prévios (send_ledger, F2-06) deste
 * contato. 0 → é o primeiro (o disclosure precisa estar na mensagem). Só sends CONFIRMADOS
 * contam: um 'queued'/'failed' não alcançou o lead, então a próxima tentativa ainda é a
 * primeira e leva o disclosure. organization_id/contact_id de fonte confiável (row do job — regra dura nº 1).
 */
export async function countPriorAcceptedSends(db: Queryable, tenantId: string, leadId: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from send_ledger
     where organization_id = $1 and contact_id = $2 and status = 'accepted'`,
    [tenantId, leadId],
  );
  return rows[0]?.n ?? 0;
}

/**
 * O corpo candidato JÁ contém o disclosure? Match por substring normalizada (lowercase +
 * colapso de espaços): no modo veto o modelo cola o template ensinado (casa); no modo inject
 * evita duplicar quando o modelo já se apresentou. ponytail: substring do template inteiro —
 * suficiente no MVP; upgrade path é matching semântico se o modelo parafrasear o disclosure.
 */
export function bodyContainsDisclosure(body: string, template: string): boolean {
  return normalize(body).includes(normalize(template));
}

/** Prepend do disclosure ao corpo (modo inject) — o disclosure abre a 1ª mensagem. */
export function prependDisclosure(body: string, template: string): string {
  return `${template.trim()}\n\n${body}`;
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}
