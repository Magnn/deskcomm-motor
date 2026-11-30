/**
 * ENTRAR NA ÁREA PELA COMPRA — quem pagou um quiz (prosperidade, caminhos, par) ou a sinastria cai DENTRO da área,
 * já logada, sem pedir código por e-mail (pedido do dono em 02/11/2026, no molde dos apps do setor: pagou, está
 * dentro). Quem prova o direito é o segredo do pedido, que só o navegador que fez o pedido tem — o mesmo que já libera
 * a leitura paga. Sem pagamento confirmado, nada abre.
 *
 * A sessão é a da área (`area_sessoes`, origem "quiz", prevista desde a 0942) e o rastro é o evento "entrou".
 *
 * Só abre para o contato que NASCEU com este pedido. O pedido acha o contato pelo e-mail digitado, sem prova de que a
 * caixa é de quem digitou: com o e-mail de uma cliente antiga, pagar o próprio pedido abria a área DELA (a conversa
 * inteira, por 30 dias). Contato que já existia entra pelo código no e-mail, como sempre.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { registrarEvento } from "./eventos";
import { criarSessao, type OrgDaArea, type SessaoCriada } from "./sessao";
import { hashDoToken } from "./token";
import { caminhoPublicoDaArea } from "./vocabulario";

/** As tabelas de pedido pago que abrem a área: os quizzes de uma pessoa (0943), a sinastria (0942) e a entrada do plano (0955). */
export type PedidoQueAbreAArea =
  | { tabela: "area_quiz_pedidos"; tipo: string }
  | { tabela: "area_sinastrias" }
  | { tabela: "area_entradas" };

export type EntradaPelaCompra =
  | { ok: true; sessao: SessaoCriada; caminho: string }
  | { ok: false; motivo: "nao_encontrado" | "nao_pago" | "entrar_pelo_codigo"; caminho?: string };

/** Folga entre o contato criado e o pedido gravado na mesma requisição (`app/api/v1/area/publica/[org]/{quiz,sinastria,entrada}`). */
const CONTATO_DO_PEDIDO_MS = 2 * 60_000;

export async function entrarPelaCompra(
  admin: SupabaseClient,
  org: OrgDaArea,
  pedido: PedidoQueAbreAArea,
  id: string,
  segredo: string,
): Promise<EntradaPelaCompra> {
  let consulta = admin
    .from(pedido.tabela)
    .select("contact_id, pago_at, created_at")
    .eq("id", id)
    .eq("organization_id", org.id)
    .eq("segredo_hash", hashDoToken(segredo));
  if (pedido.tabela === "area_quiz_pedidos") consulta = consulta.eq("tipo", pedido.tipo);
  const { data, error } = await consulta.maybeSingle();
  if (error) throw new Error(error.message);
  const achado = data as { contact_id: string; pago_at: string | null; created_at: string } | null;
  if (!achado) return { ok: false, motivo: "nao_encontrado" };
  if (!achado.pago_at) return { ok: false, motivo: "nao_pago" };

  const { data: contato, error: erroDoContato } = await admin
    .from("contacts")
    .select("created_at")
    .eq("id", achado.contact_id)
    .eq("organization_id", org.id)
    .maybeSingle();
  if (erroDoContato) throw new Error(erroDoContato.message);
  const nasceuComOPedido =
    contato !== null &&
    Date.parse((contato as { created_at: string }).created_at) >= Date.parse(achado.created_at) - CONTATO_DO_PEDIDO_MS;
  if (!nasceuComOPedido) {
    return { ok: false, motivo: "entrar_pelo_codigo", caminho: caminhoPublicoDaArea(org.slug, org.config.apelido) };
  }

  const sessao = await criarSessao(admin, org, achado.contact_id, "quiz");
  await registrarEvento(admin, {
    organizationId: org.id,
    contactId: achado.contact_id,
    tipo: "entrou",
    sessaoId: sessao.sessaoId,
    props:
      pedido.tabela === "area_entradas"
        ? { origem: "entrada", pedido: "entrada" }
        : { origem: "quiz", pedido: pedido.tabela === "area_quiz_pedidos" ? pedido.tipo : "sinastria" },
  });
  return { ok: true, sessao, caminho: caminhoPublicoDaArea(org.slug, org.config.apelido) };
}
