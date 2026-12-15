/**
 * O CARTÃO PIX MARCADO COMO PAGO. No Pix copia e cola, o WhatsApp não sabe que o dinheiro entrou: o cartão enviado
 * pela agente (`lib/channels/pedido-pix.ts`) segue "pendente" na conversa até a empresa avisar. Quando o pagamento é
 * registrado (comprovante conferido ou equipe), este aviso acha o cartão do MESMO valor e o marca como pago.
 *
 * Nunca lança: o aviso é acabamento, o pagamento já está no livro.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { sendMessageHandler } from "@/app/api/v1/messages/_handler";
import { pedidoParaConfirmar } from "@/lib/channels/pedido-pix";
import { logger } from "@/lib/logger";

/** O cartão mais velho que ainda vale confirmar. Depois disso a conversa já seguiu. */
const JANELA_MS = 3 * 24 * 60 * 60 * 1000;
const TEXTO_DO_PAGO = "Pagamento recebido ✅";

export async function marcarPedidoPixComoPago(
  admin: SupabaseClient,
  organizationId: string,
  contatoId: string,
  valorCentavos: number,
  agora = new Date(),
): Promise<"marcado" | "sem_cartao" | "falhou"> {
  try {
    const desde = new Date(agora.getTime() - JANELA_MS).toISOString();
    const { data } = await admin
      .from("messages")
      .select("conversation_id, metadata")
      .eq("organization_id", organizationId)
      .eq("contact_id", contatoId)
      .eq("direction", "outbound")
      .gte("created_at", desde)
      .or("metadata->pedido_pix.not.is.null,metadata->status_do_pedido.not.is.null")
      .order("created_at", { ascending: false })
      .limit(40);
    const linhas = (data ?? []) as { conversation_id: string; metadata: Record<string, unknown> | null }[];
    const confirmadas = new Set(
      linhas
        .map((l) => (l.metadata?.status_do_pedido as { referencia?: unknown } | undefined)?.referencia)
        .filter((r): r is string => typeof r === "string"),
    );
    const referencia = pedidoParaConfirmar(linhas, valorCentavos, confirmadas);
    if (referencia === null) return "sem_cartao";
    const conversa = linhas.find((l) => (l.metadata?.pedido_pix as { referencia?: unknown } | undefined)?.referencia === referencia)!;
    await sendMessageHandler(
      admin,
      {
        organization_id: organizationId,
        actor: { type: "webhook_source", id: "pedido-pix-pago" },
        requestId: `pedido-pix-pago-${referencia}`,
      },
      {
        conversation_id: conversa.conversation_id,
        type: "text",
        body: TEXTO_DO_PAGO,
        metadata: { status_do_pedido: { referencia }, idempotency_key: `pedido-pix-pago-${referencia}` },
      },
    );
    return "marcado";
  } catch (err) {
    logger.warn("pedido pix: aviso de pago falhou", {
      organization_id: organizationId,
      error: err instanceof Error ? err.message : String(err),
    });
    return "falhou";
  }
}
