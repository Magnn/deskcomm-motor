/**
 * O QUE A GUIA LEMBRA DE VOCÊ (pedido do dono em 20/12/2026, depois da análise da tela por fora): a cliente vê o que a
 * guia usa para acompanhá-la e pode mandar esquecer. Gera confiança e cumpre a LGPD (acesso e eliminação).
 *
 * A fonte é a MESMA do turno: `areaDoContato` (o bloco "o que ela já viveu na área") e os sinais (`area_sinais`). Da
 * conversa, só a CONTAGEM das anotações e se há resumo: o texto delas é ferramenta de atendimento (fala de oferta, de
 * recusa, às vezes de risco) e mostrá-lo cru feriria mais do que esclareceria. Esquecer, porém, apaga o texto de verdade.
 *
 * O diário não entra: a área promete que ele é só dela, e a guia não o lê.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { areaDoContato, type AreaDoContato } from "@/lib/agent-engine/agent/area-do-cliente-block";
import type { Queryable } from "@/lib/agent-engine/queue/queue";

export interface MemoriaDaGuia extends AreaDoContato {
  /** Sinais dela nos últimos 30 dias (o que o termômetro e o turno leem). */
  sinais: number;
  /** Anotações que a guia escreveu sobre a conversa. */
  anotacoes: number;
  /** Se há resumo da conversa guardado. */
  resumo: boolean;
}

/** O que ela pode mandar esquecer, cada um com o seu efeito real em `esquecerNaMemoria`. */
export const O_QUE_ESQUECER = ["o_que_pesa", "sinais", "conversa"] as const;
export type OQueEsquecer = (typeof O_QUE_ESQUECER)[number];

const DIAS_DOS_SINAIS = 30;

/** Nada guardado: a seção mostra só a frase de vazio. Pura. */
export function nadaGuardado(m: MemoriaDaGuia): boolean {
  return (
    !m.nascimento &&
    !m.foco &&
    !m.oQuePesa?.trim() &&
    m.leituras.length === 0 &&
    !m.mao &&
    m.quizzes.length === 0 &&
    m.sinastrias.length === 0 &&
    m.sinais === 0 &&
    m.anotacoes === 0 &&
    !m.resumo
  );
}

export async function memoriaDaGuia(db: Queryable, organizationId: string, contactId: string): Promise<MemoriaDaGuia> {
  const [area, contas] = await Promise.all([
    areaDoContato(db, organizationId, contactId),
    db.query<{ sinais: string; anotacoes: string; resumo: boolean }>(
      `select
         (select count(*) from area_sinais where organization_id = $1 and contact_id = $2
            and created_at > now() - make_interval(days => $3::int))::text as sinais,
         (select count(*) from lead_notes where organization_id = $1 and contact_id = $2)::text as anotacoes,
         exists (select 1 from lead_checkpoints where organization_id = $1 and contact_id = $2 and rolling_summary <> '') as resumo`,
      [organizationId, contactId, DIAS_DOS_SINAIS],
    ),
  ]);
  const c = contas.rows[0];
  return { ...area, sinais: Number(c?.sinais ?? 0), anotacoes: Number(c?.anotacoes ?? 0), resumo: c?.resumo === true };
}

/**
 * Esquece de verdade, sempre filtrando pela organização e pelo contato da SESSÃO. Devolve se algo mudou.
 *  - o_que_pesa: limpa as palavras dela no perfil (o foco fica: é escolha de tela, ela troca na entrada);
 *  - sinais: apaga todos os sinais dela;
 *  - conversa: apaga as anotações e zera o resumo da conversa. As mensagens trocadas ficam (são a conversa em si).
 */
export async function esquecerNaMemoria(admin: SupabaseClient, organizationId: string, contactId: string, oQue: OQueEsquecer): Promise<boolean> {
  if (oQue === "o_que_pesa") {
    const { data, error } = await admin
      .from("area_perfis")
      .update({ o_que_pesa: null })
      .eq("organization_id", organizationId)
      .eq("contact_id", contactId)
      .not("o_que_pesa", "is", null)
      .select("contact_id");
    if (error) throw new Error(error.message);
    return (data ?? []).length > 0;
  }
  if (oQue === "sinais") {
    const { data, error } = await admin.from("area_sinais").delete().eq("organization_id", organizationId).eq("contact_id", contactId).select("id");
    if (error) throw new Error(error.message);
    return (data ?? []).length > 0;
  }
  const [notas, resumos] = await Promise.all([
    admin.from("lead_notes").delete().eq("organization_id", organizationId).eq("contact_id", contactId).select("id"),
    admin.from("lead_checkpoints").update({ rolling_summary: "" }).eq("organization_id", organizationId).eq("contact_id", contactId).neq("rolling_summary", "").select("id"),
  ]);
  if (notas.error) throw new Error(notas.error.message);
  if (resumos.error) throw new Error(resumos.error.message);
  return (notas.data ?? []).length + (resumos.data ?? []).length > 0;
}
