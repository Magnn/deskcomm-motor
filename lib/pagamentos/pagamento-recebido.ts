/**
 * O PAGAMENTO QUE NÃO PASSOU PELO CHECKOUT — a pessoa pagou por fora, e alguém da equipe registra.
 *
 * ─── O caso que fez este arquivo existir ─────────────────────────────────────────────
 * Medido em produção em 11/10/2026: um cliente tentou o link de pagamento três vezes, não
 * conseguiu, e pagou por Pix direto na chave da empresa. O checkout nunca soube da venda, então
 * nada do que uma compra faz aconteceu: o contato seguiu como "não pagou" (e o agente voltaria a
 * cobrá-lo), o negócio ficou aberto e sem valor, e a venda não foi reportada à plataforma de
 * anúncio. O conserto foi feito à mão, direto no banco.
 *
 * ─── O que faz ───────────────────────────────────────────────────────────────────────
 * O mesmo que o aviso do checkout (`compra-cakto.ts`), com as mesmas pontas:
 *   marca `pago`, `produto:<nome>` e `compra:<chave>` → anota na linha do tempo, com quem
 *   registrou → grava o valor no negócio → FECHA o negócio aberto como ganho (é o fechamento com
 *   valor que reporta a venda) → tira a pessoa das retomadas → opcionalmente inicia a entrega.
 *
 * A diferença para o checkout é o fechamento: lá o negócio é fechado depois, pelo agente ou pelo
 * fluxo; aqui quem registra está afirmando que o dinheiro entrou, e a venda fecha na hora.
 *
 * ─── Idempotência ────────────────────────────────────────────────────────────────────
 * A tela gera uma chave por abertura do diálogo. Clique duplo ou reenvio encontra a marca
 * `compra:manual-<chave>` e não registra de novo.
 *
 * Orquestração pura, com as pontas injetadas — como `aplicarEventoDaCakto`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { lerCatalogo } from "@/lib/catalogo/tipos";
import { emitLeadActivity } from "@/lib/leads/activity-emitter";
import { reportarCompraAvulsa } from "@/lib/conversoes/compra-avulsa";
import { logger } from "@/lib/logger";
import { extrasDaConfig, slugDoExtra } from "@/lib/preco/extras";
import { lerPricing } from "@/lib/preco/tipos";
import { slugDoProduto } from "@/lib/preco/pos-venda";

import { depsReais as depsDaCompra, negocioQueRecebeOValor, type DepsDaCompra, type NegocioDoContato } from "./compra-cakto";
import { pedirTurnoDoPagamento } from "./pedir-turno-do-pagamento";
import { ROTULO_DO_METODO, type DesfechoDoNegocio, type PagamentoRecebido, type ResultadoDoPagamento, type SugestaoDePagamento } from "./pagamento-recebido-tipos";

export {
  METODOS_DE_PAGAMENTO,
  ROTULO_DO_METODO,
  pagamentoRecebidoSchema,
  type DesfechoDaEntrega,
  type DesfechoDoNegocio,
  type MetodoDePagamento,
  type PagamentoRecebido,
  type ResultadoDoPagamento,
  type SugestaoDePagamento,
} from "./pagamento-recebido-tipos";
import { liberarCompraDaArea } from "@/lib/area-do-cliente/compras-da-area";
import { EXTRA_DO_CIRCULO, ativarCirculo } from "@/lib/area-do-cliente/circulo";
import { marcarPedidoPixComoPago } from "./pedido-pix-pago";

export interface DepsDoPagamento extends Pick<DepsDaCompra, "gravarCompra" | "registrarValorNoNegocio" | "pararFluxosVivos" | "acharFluxoDeEntrega" | "inscrever"> {
  lerContato(contatoId: string): Promise<{ id: string; tags: string[] } | null>;
  anotar(contatoId: string, texto: string): Promise<void>;
  /** Os negócios do contato, para decidir qual fecha. */
  negociosDoContato(contatoId: string): Promise<NegocioDoContato[]>;
  /**
   * Grava o fato de dinheiro no ledger de receita — é dele que o Dashboard e a aba Receita somam.
   * Idempotente pela chave do registro. Falha aqui não desfaz o registro: lança, e quem chama decide.
   */
  registrarReceita(
    contatoId: string,
    receita: { chave: string; valorCentavos: number; produto: string; metodo: string; pagoEm: string; extra?: string; quantidade?: number },
  ): Promise<void>;
  /** Grava só as marcas do contato: a cobrança avulsa não é a compra do produto principal. */
  marcarContato(contatoId: string, tags: string[]): Promise<void>;
  /** Leva a cobrança avulsa à plataforma de anúncio que trouxe o lead. Nunca lança. */
  reportarAvulsa(contatoId: string, compra: { chave: string; valorCentavos: number; produto: string; pagoEm: string }): Promise<void>;
  /**
   * Libera na área do cliente o que a cobrança avulsa compra lá (o Círculo, um quiz…), como o aviso da Stripe faz.
   * Sem isto, o Círculo vendido pela agente e pago pela chave entrava no livro e o app seguia fechado. Nunca lança.
   */
  liberarNaArea?(contatoId: string, compra: { chave: string; extra: string; metodo: string }): Promise<void>;
  /** Marca como pago o cartão Pix nativo do mesmo valor, se a agente mandou um (`pedido-pix-pago.ts`). Nunca lança. */
  marcarCartaoPixPago?(contatoId: string, valorCentavos: number): Promise<void>;
  /** Acorda a agente na conversa, para ela entregar a cobrança avulsa paga. Falha aqui não desfaz o registro. */
  pedirTurnoDaAgente(contatoId: string, conversaId: string): Promise<void>;
  /** A cobrança já no livro que parece ser este mesmo pagamento: mesmo contato, valor próximo, até 2 dias. */
  pagamentoParecido(
    contatoId: string,
    valorCentavos: number,
    pagoEm: string,
  ): Promise<{ valorCentavos: number; provedor: string; quando: string } | null>;
  /** Fecha o negócio como ganho pela regra de encerramento do produto. `false` = não fechou. */
  fecharComoGanho(leadId: string): Promise<boolean>;
}

const MARGEM_DO_PARECIDO_CENTS = 300;
const JANELA_DO_PARECIDO_MS = 2 * 24 * 60 * 60 * 1000;

const reaisTexto = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace(".", ",")}`;

export async function registrarPagamentoRecebido(
  deps: DepsDoPagamento,
  entrada: { contatoId: string; pagamento: PagamentoRecebido; agora: Date; conversaId?: string; registradoPor?: string },
): Promise<ResultadoDoPagamento> {
  const { contatoId, pagamento, agora, conversaId } = entrada;
  const assinatura = entrada.registradoPor ?? "Registrado pela equipe";
  const contato = await deps.lerContato(contatoId);
  if (contato === null) return { resultado: "contato_nao_encontrado" };

  const marca = `compra:manual-${pagamento.chave}`;
  if (contato.tags.includes(marca)) return { resultado: "ja_registrado" };

  const pagoEm = pagamento.pago_em ?? agora.toISOString();
  // A chave só barra o clique duplo. O mesmo Pix lançado à mão depois do automático soma a venda duas vezes
  // (medido em outubro: três casos), então quem registra vê o aviso e decide.
  if (!pagamento.confirmar_repetido) {
    const parecido = await deps.pagamentoParecido(contato.id, pagamento.valor_cents, pagoEm);
    if (parecido !== null) return { resultado: "parecido", ...parecido };
  }
  // COBRANÇA AVULSA: entra no livro com `extra`, como o aviso da Stripe, e não fecha o negócio nem marca a pessoa como
  // compradora do produto principal. Sem o `extra`, a pergunta paga pela chave ficava registrada e nunca era entregue:
  // o turno da agente só enxerga o pagamento por esse campo.
  if (pagamento.extra) {
    await deps.marcarContato(contato.id, Array.from(new Set([...contato.tags, marca, `extra:${pagamento.extra}`])));
    await deps.registrarReceita(contato.id, {
      chave: pagamento.chave,
      valorCentavos: pagamento.valor_cents,
      produto: pagamento.produto,
      metodo: pagamento.metodo,
      pagoEm,
      extra: pagamento.extra,
      ...(pagamento.quantidade ? { quantidade: pagamento.quantidade } : {}),
    });
    await deps.anotar(
      contato.id,
      `Pagamento recebido fora do checkout: ${pagamento.produto} (${reaisTexto(pagamento.valor_cents)}, ${ROTULO_DO_METODO[pagamento.metodo]}). ${assinatura}.`,
    );
    await deps.reportarAvulsa(contato.id, { chave: pagamento.chave, valorCentavos: pagamento.valor_cents, produto: pagamento.produto, pagoEm });
    await deps.liberarNaArea?.(contato.id, { chave: pagamento.chave, extra: pagamento.extra, metodo: pagamento.metodo });
    await deps.marcarCartaoPixPago?.(contato.id, pagamento.valor_cents);
    if (conversaId === undefined) return { resultado: "registrado", negocio: "sem_negocio", entrega: "nao_pedida" };
    await deps.pedirTurnoDaAgente(contato.id, conversaId);
    return { resultado: "registrado", negocio: "sem_negocio", entrega: "iniciada" };
  }
  await deps.gravarCompra(contato.id, {
    tags: Array.from(new Set([...contato.tags, "pago", `produto:${slugDoProduto(pagamento.produto) || "outro"}`, marca])),
    ultimaCompra: {
      pedido: `manual-${pagamento.chave}`,
      produto: pagamento.produto,
      valor_centavos: pagamento.valor_cents,
      cupom: null,
      metodo: pagamento.metodo,
      pago_em: pagoEm,
    },
  });
  // O dinheiro entra no ledger ANTES do resto: o painel soma o ledger, e uma venda fechada sem ele
  // é a venda que "não aparece no dashboard" (medido em produção em 11/10/2026).
  await deps.registrarReceita(contato.id, {
    chave: pagamento.chave,
    valorCentavos: pagamento.valor_cents,
    produto: pagamento.produto,
    metodo: pagamento.metodo,
    pagoEm,
  });
  await deps.anotar(
    contato.id,
    `Pagamento recebido fora do checkout: ${pagamento.produto} (${reaisTexto(pagamento.valor_cents)}, ${ROTULO_DO_METODO[pagamento.metodo]}). ${assinatura}.`,
  );

  // Qual negócio é o desta venda — a mesma régua do checkout. Lida ANTES de gravar o valor: é ela
  // que diz se há um negócio aberto para fechar.
  const alvo = negocioQueRecebeOValor(await deps.negociosDoContato(contato.id), pagamento.valor_cents, agora);
  // Grava o valor (e, se o negócio JÁ estava ganho, refaz o envio da venda — `compra-cakto.ts`).
  await deps.registrarValorNoNegocio(contato.id, pagamento.valor_cents);

  let negocio: DesfechoDoNegocio;
  if (alvo === null) negocio = "sem_negocio";
  else if (alvo.jaGanho) negocio = "ja_estava_ganho";
  // O fechamento vem DEPOIS do valor: é o evento de fechamento que reporta a venda, e ele precisa
  // encontrar o valor gravado.
  else negocio = (await deps.fecharComoGanho(alvo.id)) ? "fechado" : "nao_fechou";
  // Sem negócio fechado agora, nenhum evento de fechamento reporta a venda: ela vai como compra avulsa (id próprio,
  // pela referência do pagamento). Medido em 27/11/2026: R$ 65 de anúncio, registrado à mão, nunca chegou à Meta.
  // `ja_estava_ganho` fica de fora: ali o envio da venda já é refeito por `registrarValorNoNegocio`.
  if (negocio === "sem_negocio" || negocio === "nao_fechou") {
    await deps.reportarAvulsa(contato.id, { chave: pagamento.chave, valorCentavos: pagamento.valor_cents, produto: pagamento.produto, pagoEm });
  }

  await deps.marcarCartaoPixPago?.(contato.id, pagamento.valor_cents);

  // Quem pagou não pode continuar recebendo "quer continuar?".
  await deps.pararFluxosVivos(contato.id, "compra_aprovada");

  if (!pagamento.iniciar_entrega) return { resultado: "registrado", negocio, entrega: "nao_pedida" };
  const fluxo = await deps.acharFluxoDeEntrega(pagamento.produto);
  if (fluxo === null) return { resultado: "registrado", negocio, entrega: "sem_fluxo", motivoDaEntrega: "nenhum fluxo de entrega ativo" };
  const inscricao = await deps.inscrever(contato.id, fluxo);
  if (!inscricao.ok) return { resultado: "registrado", negocio, entrega: "sem_fluxo", motivoDaEntrega: inscricao.motivo };
  return { resultado: "registrado", negocio, entrega: "iniciada" };
}

/**
 * As pontas de verdade. `admin` é service-role (a organização vem da SESSÃO de quem registra, nunca
 * do corpo); o fechamento do negócio é injetado pela rota, porque usa o client e o ator do pedido.
 */
export function depsReaisDoPagamento(
  admin: SupabaseClient,
  ctx: { organizationId: string; requestId: string; userId: string | null; fecharComoGanho: (leadId: string) => Promise<boolean> },
): DepsDoPagamento {
  const { organizationId, requestId, userId } = ctx;
  const daCompra = depsDaCompra(admin, organizationId, requestId, userId ?? "comprovante");
  return {
    gravarCompra: daCompra.gravarCompra,
    registrarValorNoNegocio: daCompra.registrarValorNoNegocio,
    pararFluxosVivos: daCompra.pararFluxosVivos,
    acharFluxoDeEntrega: daCompra.acharFluxoDeEntrega,
    inscrever: daCompra.inscrever,
    fecharComoGanho: ctx.fecharComoGanho,

    async liberarNaArea(contatoId, compra) {
      const pagamentoId = `manual-${compra.chave}`;
      try {
        await liberarCompraDaArea(admin, organizationId, contatoId, pagamentoId, compra.extra, {}, compra.metodo);
        if (compra.extra === EXTRA_DO_CIRCULO) await ativarCirculo(admin, organizationId, contatoId, pagamentoId);
      } catch (err) {
        logger.error("pagamento recebido: liberar na área falhou", {
          organization_id: organizationId,
          extra: compra.extra,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    },

    async marcarCartaoPixPago(contatoId, valorCentavos) {
      await marcarPedidoPixComoPago(admin, organizationId, contatoId, valorCentavos);
    },

    async lerContato(contatoId) {
      const { data } = await admin.from("contacts").select("id, tags").eq("organization_id", organizationId).eq("id", contatoId).maybeSingle();
      const c = data as { id: string; tags: string[] | null } | null;
      return c === null ? null : { id: c.id, tags: c.tags ?? [] };
    },

    async registrarReceita(contatoId, receita) {
      const { error } = await admin.from("revenue_ledger").insert({
        organization_id: organizationId,
        event_type: "charge",
        amount_cents: receita.valorCentavos,
        currency: "BRL",
        provider: "manual",
        external_event_id: `manual-${receita.chave}`,
        occurred_at: receita.pagoEm,
        contact_id: contatoId,
        created_by_user_id: userId,
        metadata: {
          produto: receita.produto,
          metodo: receita.metodo,
          ...(receita.extra ? { extra: receita.extra } : {}),
          ...(receita.quantidade ? { quantidade: receita.quantidade } : {}),
        },
      });
      // 23505 = o mesmo registro já está no ledger (reenvio): não é falha.
      if (error && error.code !== "23505") throw new Error(`ledger de receita: ${error.message}`);
    },

    async marcarContato(contatoId, tags) {
      const { error } = await admin.from("contacts").update({ tags }).eq("organization_id", organizationId).eq("id", contatoId);
      if (error) throw new Error(`marcas do contato: ${error.message}`);
    },

    async reportarAvulsa(contatoId, compra) {
      const reportada = await reportarCompraAvulsa(admin as never, {
        organizationId,
        contactId: contatoId,
        referencia: `manual-${compra.chave}`,
        valorCentavos: compra.valorCentavos,
        moeda: "BRL",
        ocorridaEm: new Date(compra.pagoEm),
        produto: compra.produto,
      });
      if (reportada.status === "error") {
        logger.warn("[pagamento-recebido] compra avulsa não foi reportada à plataforma de anúncio", {
          organization_id: organizationId,
          request_id: requestId,
          motivo: reportada.motivo,
        });
      }
    },

    async pedirTurnoDaAgente(contatoId, conversaId) {
      try {
        await pedirTurnoDoPagamento(admin, { organizationId, conversaId, contatoId, fonte: "pagamento_de_extra" });
      } catch (err) {
        logger.warn("[pagamento-recebido] extra registrado, mas o turno da agente não foi pedido", {
          organization_id: organizationId,
          request_id: requestId,
          motivo: err instanceof Error ? err.message : String(err),
        });
      }
    },

    async pagamentoParecido(contatoId, valorCentavos, pagoEm) {
      const instante = new Date(pagoEm).getTime();
      const { data, error } = await admin
        .from("revenue_ledger")
        .select("amount_cents, provider, occurred_at")
        .eq("organization_id", organizationId)
        .eq("contact_id", contatoId)
        .eq("event_type", "charge")
        .gte("amount_cents", valorCentavos - MARGEM_DO_PARECIDO_CENTS)
        .lte("amount_cents", valorCentavos + MARGEM_DO_PARECIDO_CENTS)
        .gte("occurred_at", new Date(instante - JANELA_DO_PARECIDO_MS).toISOString())
        .lte("occurred_at", new Date(instante + JANELA_DO_PARECIDO_MS).toISOString())
        .order("occurred_at", { ascending: false })
        .limit(1);
      if (error) throw new Error(`ledger de receita: ${error.message}`);
      const l = (data ?? [])[0] as { amount_cents: number; provider: string; occurred_at: string } | undefined;
      return l ? { valorCentavos: Number(l.amount_cents), provedor: l.provider, quando: l.occurred_at } : null;
    },

    async negociosDoContato(contatoId) {
      const { data } = await admin
        .from("crm_leads")
        .select("id, status, value_cents, closed_at, last_activity_at, created_at")
        .eq("organization_id", organizationId)
        .eq("contact_id", contatoId);
      return (data ?? []) as NegocioDoContato[];
    },

    async anotar(contatoId, texto) {
      const { data } = await admin
        .from("crm_leads")
        .select("id")
        .eq("organization_id", organizationId)
        .eq("contact_id", contatoId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const leadId = (data as { id: string } | null)?.id;
      if (leadId === undefined) return;
      await emitLeadActivity(admin, {
        organizationId,
        leadId,
        contactId: contatoId,
        type: "note",
        sourceModule: "pagamento_recebido",
        sourceId: requestId,
        actor: userId === null ? { type: "webhook_source", id: "comprovante" } : { type: "user", id: userId },
        reason: texto,
      });
    },
  };
}

/**
 * O que oferecer no diálogo: os produtos que o agente da organização vende, com o valor de cada um.
 * Pura. Preço cheio para os da tabela; o valor próprio para as ofertas de pós-venda e do catálogo.
 * Mesmo nome em duas fontes fica com o primeiro valor visto.
 */
export function sugestoesDePagamento(configs: readonly unknown[]): SugestaoDePagamento[] {
  const vistos = new Map<string, SugestaoDePagamento>();
  const por = (produto: string, valor_cents: number) => {
    const nome = produto.trim();
    const chave = slugDoProduto(nome);
    if (nome === "" || chave === "" || vistos.has(chave)) return;
    vistos.set(chave, { produto: nome, valor_cents });
  };
  for (const config of configs) {
    const preco = lerPricing(config);
    if (preco) {
      for (const link of preco.steps[0]?.product_links ?? []) por(link.name, preco.list_price_cents);
      if (preco.post_sale) {
        for (const link of preco.post_sale.product_links) por(link.name, preco.post_sale.price_cents);
        for (const oferta of preco.post_sale.next_offers ?? []) for (const link of oferta.product_links) por(link.name, oferta.price_cents);
      }
    }
    for (const p of lerCatalogo(config)?.produtos ?? []) por(p.nome, p.preco_cents);
  }
  // As cobranças avulsas (pergunta nova, sinastria…) por último. Medido em 21/10/2026: o atendente quis mandar o Pix
  // de uma pergunta nova e o diálogo só listava trabalhos e produtos do catálogo.
  for (const config of configs) {
    for (const e of extrasDaConfig(lerPricing(config))) {
      const nome = e.name.trim();
      const chave = slugDoProduto(nome);
      if (nome === "" || chave === "" || vistos.has(chave)) continue;
      vistos.set(chave, { produto: nome, valor_cents: e.price_cents, extra: slugDoExtra(nome) });
      for (const q of [...(e.quantity_prices ?? [])].sort((a, b) => a.quantity - b.quantity)) {
        vistos.set(`${chave}-x${q.quantity}`, { produto: `${q.quantity}× ${nome}`, valor_cents: q.price_cents, extra: slugDoExtra(nome), quantidade: q.quantity });
      }
    }
  }
  return [...vistos.values()];
}
