/**
 * O RAIO-X DO VÍDEO em execução: `POST /api/v1/criativos/raio-x` grava a linha `pendente` em `criativos_raio_x`,
 * responde na hora e chama `processarRaioX` depois da resposta (`after()` do Next). Aqui o vídeo do anúncio é
 * baixado pela Página dona dele, passa por `fazerRaioX` com a visão e a transcrição da organização
 * (`depsDaOrganizacao`, a mesma montagem da derivação de mídia) e a linha vira `pronto` ou `falhou` com o motivo em
 * português — que é o que a tela mostra.
 *
 * Fora do dreno do `event_log` de propósito: o dreno processa um evento por vez, e um raio-x de 30–60 s seguraria
 * atrás dele a transcrição dos áudios que chegam no atendimento. Se o processo cair no meio, a linha fica
 * `pendente`; a leitura (`lerRaioX`) a dá por interrompida depois de `PENDENTE_ESQUECIDO_MS`, e a pessoa pede de novo.
 */
import { tokenDaPagina } from "@/lib/channels/messenger/paginas";
import { BYTES_MAXIMOS_DO_VIDEO, fazerRaioX, RaioXFalhou } from "@/lib/criativos/raio-x";
import { logger } from "@/lib/logger";
import { lerCredencialDeLeitura } from "@/lib/plataformas-de-anuncio/credenciais-de-leitura";
import { arquivoDoVideoDoAnuncio, motivoEmPortugues } from "@/lib/plataformas-de-anuncio/meta/video-do-anuncio";
import { createAdminClient } from "@/lib/supabase/admin";
import { MARCADOR_NAO_LIDA, depsDaOrganizacao } from "@/workers/media-derive-worker";

interface Pedido {
  id: string;
  organization_id: string;
  meta_ad_id: string;
  nome: string;
  curva: unknown;
  segundo_da_queda: number | null;
  status: string;
}

export async function processarRaioX(organizationId: string, raioXId: string): Promise<void> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("criativos_raio_x")
    .select("id, organization_id, meta_ad_id, nome, curva, segundo_da_queda, status")
    .eq("id", raioXId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  const pedido = data as Pedido | null;
  if (!pedido || pedido.status !== "pendente") return;

  const terminar = async (campos: { status: "pronto" | "falhou"; resultado?: unknown; erro?: string }) => {
    const { error } = await admin
      .from("criativos_raio_x")
      .update({ ...campos, updated_at: new Date().toISOString() })
      .eq("id", pedido.id)
      .eq("organization_id", pedido.organization_id);
    if (error) logger.error("[raio-x] não gravou o desfecho", { raio_x_id: pedido.id, error: error.message });
  };

  try {
    const credencial = await lerCredencialDeLeitura(admin, pedido.organization_id, "meta_ads");
    if (!credencial.ok) {
      await terminar({ status: "falhou", erro: "A conexão com a Meta não está disponível. Reconecte em Anúncios." });
      return;
    }
    const arquivo = await arquivoDoVideoDoAnuncio(
      credencial.credencial.accessToken,
      pedido.meta_ad_id,
      (pageId) => tokenDaPagina(admin, { organizationId: pedido.organization_id, pageId }),
      BYTES_MAXIMOS_DO_VIDEO,
    );
    if (!arquivo.ok) {
      await terminar({ status: "falhou", erro: motivoEmPortugues(arquivo.motivo) });
      return;
    }

    const deps = await depsDaOrganizacao(admin, pedido.organization_id, false);
    const curva = Array.isArray(pedido.curva) ? pedido.curva.filter((v): v is number => typeof v === "number") : [];
    const resultado = await fazerRaioX(
      arquivo.buffer,
      { nome: pedido.nome, curva, segundoDaQueda: pedido.segundo_da_queda },
      {
        transcriber: {
          // O transcritor devolve o marcador quando não há como ouvir: no raio-x, isso é "sem fala", não fala.
          transcribe: async (audio, mime) => {
            const texto = await deps.transcriber.transcribe(audio, mime);
            return texto === MARCADOR_NAO_LIDA ? "" : texto;
          },
        },
        olhar: async (buffer, mime, pergunta) => {
          const texto = await deps.describeImage(buffer, mime, pergunta);
          if (texto === MARCADOR_NAO_LIDA) {
            throw new RaioXFalhou("A organização não tem uma IA que enxergue imagens. Escolha uma em Agente de IA › Provedores (Ver imagens).");
          }
          return texto;
        },
      },
    );
    await terminar({ status: "pronto", resultado });
    logger.info("[raio-x] pronto", { organization_id: pedido.organization_id, raio_x_id: pedido.id, falas: resultado.falas.length });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    // O começo da resposta da visão (conteúdo do anúncio, sem dado de cliente) diz por que o formato não bateu.
    const amostra = err instanceof RaioXFalhou && typeof err.cause === "string" ? err.cause : undefined;
    logger.warn("[raio-x] falhou", { organization_id: pedido.organization_id, raio_x_id: pedido.id, detail, ...(amostra ? { amostra } : {}) });
    await terminar({
      status: "falhou",
      erro: err instanceof RaioXFalhou ? err.message : "O raio-x não terminou. Tente de novo em alguns minutos.",
    });
  }
}
