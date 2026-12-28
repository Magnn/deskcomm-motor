/**
 * ELA ESTÁ ESCREVENDO PELO APP (22/12/2026, anúncio direto para o chat do app). O prompt da agente foi escrito para o
 * WhatsApp e, desde que o número começou a sair do ar, pede para salvar o contato, avisa que o número vai cair e convida
 * para o app. Para quem já está no app isso é ruído — e para quem chegou pelo anúncio do app, sem telefone, é um
 * caminho que não existe. O código diz à agente onde ela está; o prompt não precisa saber.
 *
 * `so_pelo_app` (28/12/2026): ela escreve pelo WhatsApp, mas a resposta fica guardada no app porque o canal cobraria
 * (`vaiProAppPorSerCobrada`). Sem saber disso, a agente dizia "fica por aqui mesmo" numa mensagem que só o app mostrava.
 *
 * `so_app`: sem telefone e sem WhatsApp (nasceu no app). `pelo_app`: a última mensagem dela veio do app.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { semCanalProprio, vaiProAppPorSerCobrada } from "./canal-da-resposta";
import { ORIGEM_DA_AREA } from "./marcas";

export type OndeElaEsta = "so_app" | "pelo_app" | "so_pelo_app" | null;

/** Nunca lança: na dúvida, `null` (o turno segue como sempre foi). */
export async function ondeElaEsta(admin: SupabaseClient, organizationId: string, contactId: string, conversationId: string): Promise<OndeElaEsta> {
  try {
    const [{ data: contato }, { data: ultima }] = await Promise.all([
      admin.from("contacts").select("phone_number, wa_identity, wa_lid").eq("organization_id", organizationId).eq("id", contactId).maybeSingle(),
      admin
        .from("messages")
        .select("metadata")
        .eq("organization_id", organizationId)
        .eq("conversation_id", conversationId)
        .eq("direction", "inbound")
        .order("created_at", { ascending: false })
        .limit(1),
    ]);
    if (semCanalProprio(contato as { phone_number: string | null; wa_identity: string | null; wa_lid: string | null } | null)) return "so_app";
    const origem = ((ultima ?? [])[0] as { metadata?: Record<string, unknown> | null } | undefined)?.metadata?.origem;
    if (origem === ORIGEM_DA_AREA) return "pelo_app";
    return (await vaiProAppPorSerCobrada(admin, organizationId, conversationId)) ? "so_pelo_app" : null;
  } catch {
    return null;
  }
}

/** O bloco do turno. Vazio fora do app. Puro. */
export function blocoDaConversaPeloApp(onde: OndeElaEsta): string {
  if (!onde) return "";
  if (onde === "so_pelo_app") {
    return (
      "\n\nO ATENDIMENTO DELA AGORA É PELO APP: ela escreveu pelo WhatsApp, mas a sua resposta fica guardada no app, e no WhatsApp ela só recebe o link para abrir. " +
      "Neste turno isto vale por cima de qualquer regra que mande seguir pelo WhatsApp ou não insistir. " +
      "Responda ao que ela trouxe, porque ela vai ler no app, e peça com carinho e firmeza que ela continue a conversa por lá. " +
      'Nunca diga "fica por aqui", "pode me responder por aqui mesmo", "esquece o link" nem que não precisa abrir. ' +
      "Se ela disse que não consegue ou não entende, explique em passos curtos: tocar no link azul que chegou no WhatsApp, esperar abrir, e a conversa de vocês aparece, sem senha e sem baixar nada; se ela tiver alguém por perto, pode pedir ajuda. " +
      "Não escreva o link: o sistema manda."
    );
  }
  const base =
    "\n\nONDE ELA ESTÁ AGORA: ela está te escrevendo pelo app, no chat. Não peça para salvar o seu contato, não diga que o número vai sair do ar e não convide para o app nem mande link do app: ela já está nele. Siga o atendimento como sempre, do mesmo jeito.";
  if (onde === "pelo_app") return base;
  return (
    base +
    " Ela chegou direto pelo app, sem WhatsApp: não peça o número dela e não mande para o WhatsApp. Tudo acontece aqui, até o pagamento — a chave Pix e o Pix copia e cola aparecem para ela com botão de copiar, e ela manda o comprovante por foto ou PDF neste mesmo chat."
  );
}
