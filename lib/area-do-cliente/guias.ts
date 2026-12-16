/**
 * O CATÁLOGO DE GUIAS da área (aba "Catálogo"): um cartão por número ATIVO nas Conexões — conectado, não
 * arquivado e com agente publicado (a mesma régua do rodízio, `sessoesDoRodizio`). Número que cai some do
 * catálogo sozinho, como some do rodízio.
 *
 * Cada cartão leva ao WhatsApp daquele número. A conversa DENTRO da área continua sendo a guia da área
 * (`config.guia`, aba Guia) — o catálogo não a duplica.
 *
 * A foto é a do perfil do WhatsApp na Meta (número oficial); quem troca a foto em Conexões › Perfil do
 * WhatsApp troca o cartão. Sem foto (número de QR, Meta fora), o cartão mostra a inicial.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { metaCredsForPhoneNumberId } from "@/lib/channels/meta/credentials";
import { lerPerfilDoNumero } from "@/lib/channels/meta/perfil-do-numero";
import { CHANNEL_PROVIDER_META } from "@/lib/channels/capabilities";
import { sessoesDoRodizio } from "@/lib/plataformas-de-anuncio/rodizio-de-numeros";
import { logger } from "@/lib/logger";

export interface PerfilDaGuia {
  especialidade?: string;
  frase?: string;
}

export interface GuiaDoCatalogo {
  nome: string;
  /** O que ela atende melhor ("Amor e reconciliação"), do perfil. `null` = sem perfil. */
  especialidade: string | null;
  /** Uma frase dela, do perfil. */
  frase: string | null;
  /** wa.me com a mensagem pronta. */
  link: string;
  foto: string | null;
}

export interface NumeroDaGuia {
  /** A conexão (channel_sessions.id): é por ela que o perfil é guardado. */
  id?: string;
  telefone: string;
  displayName: string | null;
  nomeNoPerfil: string | null;
  foto: string | null;
}

/**
 * O nome do cartão: o do perfil do aparelho, o aprovado na Meta, ou o número. Um cartão por telefone E por nome:
 * dois números com o mesmo nome são, para a cliente, a mesma guia — dois cartões iguais lado a lado parecem defeito.
 */
export function montarCatalogo(
  numeros: readonly NumeroDaGuia[],
  mensagem: string,
  perfis: Readonly<Record<string, PerfilDaGuia>> = {},
): GuiaDoCatalogo[] {
  const vistos = new Set<string>();
  const nomes = new Set<string>();
  const catalogo: GuiaDoCatalogo[] = [];
  for (const n of numeros) {
    const digitos = n.telefone.replace(/\D/g, "");
    if (!digitos || vistos.has(digitos)) continue;
    vistos.add(digitos);
    const perfil = (n.id ? perfis[n.id] : undefined) ?? {};
    const nome = n.nomeNoPerfil?.trim() || n.displayName?.trim() || `+${digitos}`;
    // shortcut: fica o primeiro número do rodízio com aquele nome; sortear entre eles se o catálogo trouxer volume.
    const chave = nome.toLocaleLowerCase("pt-BR");
    if (nomes.has(chave)) continue;
    nomes.add(chave);
    catalogo.push({
      nome,
      especialidade: perfil.especialidade?.trim() || null,
      frase: perfil.frase?.trim() || null,
      link: `https://wa.me/${digitos}?text=${encodeURIComponent(mensagem)}`,
      foto: n.foto,
    });
  }
  return catalogo;
}

// shortcut: memo por processo (1 app na VPS, ver lib/branding/instalacao.ts); trocar por tabela se houver réplicas.
const FOTO_TTL_MS = 6 * 60 * 60 * 1000;
const fotos = new Map<string, { url: string | null; ate: number }>();

async function fotoDoNumero(admin: SupabaseClient, organizationId: string, phoneNumberId: string): Promise<string | null> {
  const guardada = fotos.get(phoneNumberId);
  if (guardada && guardada.ate > Date.now()) return guardada.url;
  let url: string | null = null;
  try {
    const creds = await metaCredsForPhoneNumberId(admin, { organizationId, phoneNumberId });
    if (creds) {
      const perfil = await lerPerfilDoNumero({ phoneNumberId, token: creds.token });
      url = perfil.ok ? perfil.valor.perfil.fotoUrl : null;
    }
  } catch (err) {
    logger.warn("[area.guias] foto do perfil não lida", { phone_number_id: phoneNumberId, detalhe: err instanceof Error ? err.message : String(err) });
  }
  fotos.set(phoneNumberId, { url, ate: Date.now() + FOTO_TTL_MS });
  return url;
}

export async function guiasDaArea(
  admin: SupabaseClient,
  organizationId: string,
  mensagem: string,
  perfis: Readonly<Record<string, PerfilDaGuia>> = {},
): Promise<GuiaDoCatalogo[]> {
  const sessoes = await sessoesDoRodizio(admin, organizationId);
  if (sessoes.length === 0) return [];
  const { data, error } = await admin
    .from("channel_sessions")
    .select("id, provider, phone_number, display_name, meta_phone_number_id, metadata")
    .eq("organization_id", organizationId)
    .in("id", sessoes.map((s) => s.sessionId));
  if (error) {
    logger.warn("[area.guias] números não lidos", { organization_id: organizationId, detalhe: error.message });
    return [];
  }
  const linhas = (data ?? []) as Array<{
    id: string; provider: string; phone_number: string | null; display_name: string | null;
    meta_phone_number_id: string | null; metadata: { nome_no_perfil?: unknown } | null;
  }>;
  const numeros = await Promise.all(
    linhas
      .filter((l) => l.phone_number)
      .map(async (l) => ({
        id: l.id,
        telefone: l.phone_number as string,
        displayName: l.display_name,
        nomeNoPerfil: typeof l.metadata?.nome_no_perfil === "string" ? l.metadata.nome_no_perfil : null,
        foto: l.provider === CHANNEL_PROVIDER_META && l.meta_phone_number_id ? await fotoDoNumero(admin, organizationId, l.meta_phone_number_id) : null,
      })),
  );
  return montarCatalogo(numeros, mensagem, perfis);
}
