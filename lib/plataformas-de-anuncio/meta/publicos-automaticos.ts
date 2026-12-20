/**
 * OS PÚBLICOS AUTOMÁTICOS — três listas da operação mandadas à conta de anúncios padrão como públicos
 * personalizados e trocadas por inteiro a cada envio (botão em Meta Ads ou cron diário, para quem liga).
 *
 * Por que trocar por inteiro todo dia: um público subido à mão envelhece no dia seguinte (os da operação real
 * subidos em 14/12 seguiam sem as compradoras de 15 a 20/12), e "conversou e não comprou" só presta se quem
 * comprou SAI dele.
 *
 * Só sai o hash do telefone e do e-mail (`linhasDoPublico`). Nada é gasto: usar um público numa campanha
 * (semelhante, exclusão, remarketing) continua sendo decisão de quem anuncia.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { lerCredencialDeLeitura, type MotivoSemLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { appDoMetaAds } from "@/lib/plataformas-de-anuncio/meta/login";
import { linhasDoPublico, NOME_DO_PUBLICO, substituirPublico } from "@/lib/plataformas-de-anuncio/meta/publico-de-compradoras";
import { inspecionarToken } from "@/lib/plataformas-de-anuncio/meta/token";

export type ChaveDoPublico = "compradoras" | "recompra" | "sem_comprar";

interface Consulta {
  query<R>(texto: string, valores: unknown[]): Promise<{ rows: R[] }>;
}

const PAGOU = `select 1 from revenue_ledger r
                where r.organization_id = $1 and r.contact_id = c.id and r.event_type = 'charge' and r.amount_cents > 0`;
const CONTATO_VALIDO = `c.organization_id = $1 and c.is_merged_into is null and c.anonymized_at is null`;

/** Os públicos, na ordem do painel. O nome é a chave na conta da Meta: renomear cria outro público. */
export const PUBLICOS_AUTOMATICOS: readonly { chave: ChaveDoPublico; nome: string; descricao: string; sql: string }[] = [
  {
    chave: "compradoras",
    nome: NOME_DO_PUBLICO,
    descricao: "Quem já pagou, atualizado pelo acassIA. Use para excluir clientes da prospecção e como semente de semelhante.",
    sql: `select c.phone_number as telefone, c.email_normalized as email from contacts c where ${CONTATO_VALIDO} and exists (${PAGOU})`,
  },
  {
    chave: "recompra",
    nome: "Compradoras 2+ vezes (acassIA)",
    descricao: "Quem pagou duas vezes ou mais: a melhor semente para público semelhante.",
    sql: `select c.phone_number as telefone, c.email_normalized as email from contacts c
           where ${CONTATO_VALIDO}
             and (select count(*) from revenue_ledger r
                   where r.organization_id = $1 and r.contact_id = c.id and r.event_type = 'charge' and r.amount_cents > 0) >= 2`,
  },
  {
    chave: "sem_comprar",
    nome: "Conversou 30 dias sem comprar (acassIA)",
    descricao: "Quem falou com o atendimento nos últimos 30 dias e ainda não pagou. Para remarketing; quem compra sai no envio seguinte.",
    // Quem pediu para parar (is_blocked) fica fora: anúncio atrás de quem disse não é insistência por outro canal.
    sql: `select c.phone_number as telefone, c.email_normalized as email from contacts c
           where ${CONTATO_VALIDO} and not coalesce(c.is_blocked, false)
             and exists (select 1 from messages m
                          where m.organization_id = $1 and m.contact_id = c.id and m.direction = 'inbound'
                            and m.created_at > now() - interval '30 days')
             and not exists (${PAGOU})`,
  },
];

export type CredencialDePublicos =
  | { ok: true; token: string; conta: string }
  | { ok: false; codigo: string; mensagem: string; semConexao?: MotivoSemLeitura };

/** Token com permissão de gerenciar e conta padrão; o mesmo teste do botão e do cron. */
export async function credencialParaPublicos(admin: SupabaseClient, organizationId: string): Promise<CredencialDePublicos> {
  const credencial = await lerCredencialDeLeitura(admin, organizationId, "meta_ads");
  if (!credencial.ok) return { ok: false, codigo: "ads_sem_conexao", mensagem: "A conta de anúncios não está conectada.", semConexao: credencial.motivo };
  const { accessToken: token, contaPadrao } = credencial.credencial;
  if (!contaPadrao) return { ok: false, codigo: "ads_sem_conta_padrao", mensagem: "Escolha a conta de anúncios padrão em Configurações › Meta Ads." };
  const app = await appDoMetaAds(organizationId);
  if (!app) return { ok: false, codigo: "ads_nao_configurado", mensagem: "O login de anúncios não está configurado nesta instalação." };
  const inspecao = await inspecionarToken({ appId: app.appId, appSecret: app.appSecret, token }).catch(() => null);
  if (!inspecao?.escopos.includes("ads_management")) {
    return {
      ok: false,
      codigo: "ads_sem_permissao_de_gerenciar",
      mensagem: "A conexão de anúncios só tem permissão de leitura. Reconecte em Configurações › Meta Ads e aceite a permissão de gerenciar anúncios.",
    };
  }
  return { ok: true, token, conta: contaPadrao };
}

export interface EnvioDosPublicos {
  conta: string;
  publicos: { chave: ChaveDoPublico; nome: string; publicoId: string; criado: boolean; enviadas: number }[];
}

/** Monta as três listas e troca cada público por inteiro. Lança `PublicoError` quando a Meta recusa. */
export async function enviarPublicosAutomaticos(
  pool: Consulta,
  organizationId: string,
  credencial: { token: string; conta: string },
  buscar: typeof fetch = fetch,
): Promise<EnvioDosPublicos> {
  const publicos: EnvioDosPublicos["publicos"] = [];
  for (const p of PUBLICOS_AUTOMATICOS) {
    const { rows } = await pool.query<{ telefone: string | null; email: string | null }>(p.sql, [organizationId]);
    const r = await substituirPublico(credencial.token, credencial.conta, p, linhasDoPublico(rows), buscar);
    publicos.push({ chave: p.chave, nome: p.nome, ...r });
  }
  return { conta: credencial.conta, publicos };
}

/** O estado em `organizations.settings.publicos_de_anuncio`, lido sem nunca lançar. */
export interface EstadoDosPublicos {
  automatico: boolean;
  ultimo_envio: string | null;
  ultimo_erro: string | null;
  enviadas: Partial<Record<ChaveDoPublico, number>>;
}

export function lerEstadoDosPublicos(settings: unknown): EstadoDosPublicos {
  const bruto = (settings as { publicos_de_anuncio?: Record<string, unknown> } | null)?.publicos_de_anuncio ?? {};
  const enviadas: Partial<Record<ChaveDoPublico, number>> = {};
  const e = bruto.enviadas;
  if (e && typeof e === "object") {
    for (const p of PUBLICOS_AUTOMATICOS) {
      const n = (e as Record<string, unknown>)[p.chave];
      if (typeof n === "number" && Number.isFinite(n)) enviadas[p.chave] = n;
    }
  }
  return {
    automatico: bruto.automatico === true,
    ultimo_envio: typeof bruto.ultimo_envio === "string" ? bruto.ultimo_envio : null,
    ultimo_erro: typeof bruto.ultimo_erro === "string" ? bruto.ultimo_erro : null,
    enviadas,
  };
}

/** Grava (mescla) o estado; `jsonb_set` no banco para não pisar em outra chave de `settings` escrita ao mesmo tempo. */
export async function gravarEstadoDosPublicos(pool: Consulta, organizationId: string, parcial: Partial<EstadoDosPublicos>): Promise<void> {
  await pool.query(
    `update organizations
        set settings = jsonb_set(coalesce(settings, '{}'::jsonb), '{publicos_de_anuncio}',
                                 coalesce(settings->'publicos_de_anuncio', '{}'::jsonb) || $2::jsonb)
      where id = $1`,
    [organizationId, JSON.stringify(parcial)],
  );
}
