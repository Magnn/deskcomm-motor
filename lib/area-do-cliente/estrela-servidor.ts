/**
 * A mão da cliente guardada na ficha: as práticas são linhas de `area_eventos` (`pratica_feita`, `ref` = a palavra que
 * ela levou), então a mão acompanha a pessoa, não o aparelho. As regras da prática estão em `estrela.ts`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { ConfigDaArea } from "./config";
import { diaNoFuso } from "./dados";
import { LUGARES_DA_MAO, PALAVRAS, type MaoDaCliente, type Palavra } from "./estrela";

/** Quem abre a Travessia: todas, quando ligada; antes disso, só as fichas de teste. */
export function podeAbrirATravessia(config: Pick<ConfigDaArea, "travessia">, contactId: string): boolean {
  const t = config.travessia;
  return Boolean(t && (t.ativo || t.contatos_de_teste.includes(contactId)));
}

/** A mão a partir das práticas guardadas, da mais nova para a mais antiga. Duas no mesmo dia valem uma estrela. */
export function maoDaCliente(praticas: ReadonlyArray<{ ref: string | null; created_at: string }>, hoje: string, fuso: string): MaoDaCliente {
  const dias = new Set(praticas.map((p) => diaNoFuso(p.created_at, fuso)));
  const ultima = praticas[0]?.ref;
  return {
    n: dias.size === 0 ? 0 : ((dias.size - 1) % LUGARES_DA_MAO) + 1,
    palavra: PALAVRAS.find((p) => p === ultima) ?? null,
    feitaHoje: dias.has(hoje),
  };
}

interface Ficha {
  admin: SupabaseClient;
  org: { id: string; fuso: string };
  contactId: string;
}

async function praticasGuardadas({ admin, org, contactId }: Ficha): Promise<Array<{ id: string; ref: string | null; created_at: string }>> {
  const { data, error } = await admin
    .from("area_eventos")
    .select("id, ref, created_at")
    .eq("organization_id", org.id)
    .eq("contact_id", contactId)
    .eq("tipo", "pratica_feita")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(error.message);
  return (data ?? []) as Array<{ id: string; ref: string | null; created_at: string }>;
}

export async function lerMao(f: Ficha): Promise<MaoDaCliente> {
  return maoDaCliente(await praticasGuardadas(f), diaNoFuso(new Date().toISOString(), f.org.fuso), f.org.fuso);
}

/** Ela escolhe a palavra logo depois de praticar: até aqui, a palavra é daquela prática, mesmo que o dia tenha virado. */
const HORAS_PARA_A_PALAVRA = 3;

/** Guarda a prática de hoje (uma por dia) e, se veio, a palavra dela. Lança se o banco recusar. */
export async function guardarPratica(f: Ficha & { sessaoId: string }, palavra: Palavra | null): Promise<MaoDaCliente> {
  const agora = new Date();
  const hoje = diaNoFuso(agora.toISOString(), f.org.fuso);
  const ultima = (await praticasGuardadas(f))[0];
  const dona =
    ultima && (diaNoFuso(ultima.created_at, f.org.fuso) === hoje || (palavra && agora.getTime() - Date.parse(ultima.created_at) < HORAS_PARA_A_PALAVRA * 3_600_000)) ? ultima : null;
  if (!dona) {
    const { error } = await f.admin
      .from("area_eventos")
      .insert({ organization_id: f.org.id, contact_id: f.contactId, sessao_id: f.sessaoId, tipo: "pratica_feita", ref: palavra, props: { pratica: "estrela" } });
    if (error) throw new Error(error.message);
  } else if (palavra && dona.ref !== palavra) {
    const { error } = await f.admin.from("area_eventos").update({ ref: palavra }).eq("id", dona.id).eq("organization_id", f.org.id).eq("contact_id", f.contactId);
    if (error) throw new Error(error.message);
  }
  return lerMao(f);
}
