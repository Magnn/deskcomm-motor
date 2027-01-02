/**
 * O comprovante que acabou de chegar, no começo do turno. Com certeza, registra pelo mesmo caminho do botão Registrar
 * pagamento: entra no faturamento e vai à plataforma de anúncio. Com dúvida, nada é gravado e a agente chama a equipe.
 *
 * O ID da transação é único: a chave do registro nasce dele, e um ID já visto é recusado, seja de outro contato, seja do
 * próprio lead reaproveitando o comprovante de um atendimento anterior.
 *
 * Nunca lança: falha aqui devolve o turno ao caminho de sempre, que é chamar uma pessoa para conferir.
 */
import { randomUUID } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import { chavePrincipal } from "@/lib/preco/chave-pix";
import { EXTRA_DO_RESTANTE } from "@/lib/preco/restante";
import { descricaoDaCobranca, extrasDaConfig, slugDoExtra, totaisDoExtra } from "@/lib/preco/extras";
import type { PricingConfig } from "@/lib/preco/tipos";

import {
  blocoDaConferencia,
  cobrancasEnviadas,
  conferirComprovante, entradasCombinadas,
  idDoPix,
  pagamentosPossiveis,
  pagouParaOutro,
  pareceComprovante,
  produtoCitado,
  textoDaMidia,
  VALIDADE_DA_COBRANCA_MS,
  type FalaDaConversa,
} from "./comprovante-pix";
import { depsReaisDoPagamento, registrarPagamentoRecebido, sugestoesDePagamento } from "./pagamento-recebido";
import type { PagamentoRecebido, ResultadoDoPagamento } from "./pagamento-recebido-tipos";

interface Log {
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
}

/** O turno pode rodar de novo sobre a mesma imagem: dentro desta janela, o mesmo contato não é reaproveitamento. */
const JANELA_DA_REPETICAO_DO_TURNO_MS = 10 * 60 * 1000;

/**
 * Reenviar o MESMO comprovante no dia seguinte ao registro é lembrar que já pagou, não fraude. 01/01/2027: a cliente
 * reclamava da leitura paga e reenviou o print 76 min depois; virou "dúvida", a trava do "caiu" barrou as 5 tentativas
 * de resposta e ela ficou falando sozinha.
 */
const JANELA_DO_REENVIO_MS = 24 * 60 * 60 * 1000;

const BLOCO_DO_COMPROVANTE_REENVIADO = [
  "",
  "",
  "COMPROVANTE REENVIADO (é o mesmo de um pagamento desta pessoa que JÁ ESTÁ registrado)",
  "Ela está lembrando que já pagou. Reconheça esse pagamento em meia frase e responda ao que ela está dizendo agora. Não é pagamento novo: não diga que caiu outro, não comece entrega nova por causa dele e não cobre nada nesta resposta.",
].join("\n");

/** O comprovante é de uma compra que a pessoa fez e recebeu no app: nada a registrar, nada a conferir. */
const blocoDaCompraNoApp = (produto: string): string =>
  [
    "",
    "",
    "COMPROVANTE DE COMPRA FEITA NO APP (esta regra vence o roteiro)",
    `Este Pix é de *${produto}*, que ela comprou no aplicativo. O pagamento já está registrado e o app já liberou. Reconheça em meia frase, diga que está liberado no app e responda ao que ela está dizendo agora. Não diga que vai conferir o valor, não comece entrega por causa dele e não cobre nada nesta resposta.`,
  ].join("\n");

/** O nome no faturamento do Pix conferido cujo valor não fecha com um produto só. */
export const PRODUTO_DO_VALOR_SOLTO = "Pix pela chave (ver o que liberar)";

/** A chave do registro: `manual-<chave>` no livro de receita, com o índice único por trás. */
export const chaveDoComprovante = (idDoPix: string): string => `comprovante-${idDoPix}`;

export interface UsoDoComprovante {
  contactId: string | null;
  criadoEm: Date;
}

export interface DepsDoComprovante {
  lerUso(idDoPix: string): Promise<UsoDoComprovante | null>;
  registrar(contatoId: string, pagamento: PagamentoRecebido): Promise<ResultadoDoPagamento>;
  /**
   * A equipe já registrou À MÃO, há pouco, uma venda deste valor para este contato? 20/11/2026: o Sidnei mandou o Pix
   * de R$ 130, a equipe registrou pelo painel às 20:08:21 e o conferidor registrou de novo 15 s depois — venda em dobro
   * no faturamento e duas Compras para a Meta. Opcional: sem ela, o conferidor segue como antes.
   */
  registradoAMao?(contatoId: string, valorCents: number): Promise<boolean>;
  /**
   * Este contato já tem um comprovante do mesmo valor pago no mesmo instante (±20 min)? O print sem ID, ou com o ID
   * cortado, tem chave diferente do mesmo print bem lido: a cliente que manda de novo não pode virar venda em dobro.
   */
  mesmoPixJaRegistrado?(contatoId: string, valorCents: number, pagoEm: Date): Promise<boolean>;
  /**
   * O Pix deste comprovante já entrou pela Stripe (compra no app ou código gerado na conversa)? 02/01/2027: o Plano da
   * Semana pago no app virou uma segunda venda, com o nome de um trabalho que a pessoa não comprou, porque as outras
   * travas só olham os registros `manual`.
   */
  pagoPelaStripe?(contatoId: string, valorCents: number, janela: JanelaDaVenda): Promise<{ produto: string; noApp: boolean } | null>;
  /**
   * Nossas falas da conversa desde `desde`, direto do banco. O contexto do turno é só a ponta da conversa: 30/11/2026 a
   * Cris pagou R$ 130 dois dias depois da chave, a cobrança tinha saído da janela, e o comprovante virou "não há
   * cobrança nesta conversa" — venda fora do faturamento. Opcional: sem ela, vale só o contexto.
   */
  falasDesde?(conversationId: string, desde: Date): Promise<FalaDaConversa[]>;
}

const JANELA_DO_MESMO_PIX_MS = 20 * 60 * 1000;

/**
 * O aviso da Stripe chega segundos depois do Pix, e a hora do comprovante vem sem os segundos. Curta de propósito: numa
 * janela larga, um segundo Pix do mesmo valor, feito pela chave, ficaria fora do faturamento.
 * shortcut: dois Pix do mesmo valor em 5 min contam como um; guardar o ID do Pix que a Stripe devolve se isso ocorrer.
 */
const ANTES_DO_AVISO_DA_STRIPE_MS = 60 * 1000;
const DEPOIS_DO_AVISO_DA_STRIPE_MS = 5 * 60 * 1000;
/** Print que diz "Para Stripe" e não traz a hora: a venda do mesmo valor no último dia. */
const JANELA_SEM_HORA_MS = 24 * 60 * 60 * 1000;

interface JanelaDaVenda {
  desde: Date;
  ate: Date;
}

const janelaDaVenda = (pagoEm: Date | null, agora: Date): JanelaDaVenda =>
  pagoEm === null
    ? { desde: new Date(agora.getTime() - JANELA_SEM_HORA_MS), ate: agora }
    : { desde: new Date(pagoEm.getTime() - ANTES_DO_AVISO_DA_STRIPE_MS), ate: new Date(pagoEm.getTime() + DEPOIS_DO_AVISO_DA_STRIPE_MS) };

/** Até onde um registro à mão do mesmo valor conta como o mesmo pagamento que o comprovante traz. */
const JANELA_DO_REGISTRO_A_MAO_MS = 3 * 60 * 60 * 1000;

export function depsReaisDoComprovante(admin: SupabaseClient, organizationId: string): DepsDoComprovante {
  return {
    async lerUso(idDoPix) {
      const { data, error } = await admin
        .from("revenue_ledger")
        .select("contact_id, created_at")
        .eq("organization_id", organizationId)
        .eq("provider", "manual")
        .eq("event_type", "charge")
        .eq("external_event_id", `manual-${chaveDoComprovante(idDoPix)}`)
        .maybeSingle();
      if (error) throw new Error(`livro de receita: ${error.message}`);
      const uso = data as { contact_id: string | null; created_at: string } | null;
      return uso ? { contactId: uso.contact_id, criadoEm: new Date(uso.created_at) } : null;
    },
    async registradoAMao(contatoId, valorCents) {
      const { data, error } = await admin
        .from("revenue_ledger")
        .select("id")
        .eq("organization_id", organizationId)
        .eq("contact_id", contatoId)
        .eq("provider", "manual")
        .eq("event_type", "charge")
        .eq("amount_cents", valorCents)
        .not("created_by_user_id", "is", null)
        .gte("created_at", new Date(Date.now() - JANELA_DO_REGISTRO_A_MAO_MS).toISOString())
        .limit(1);
      if (error) throw new Error(`livro de receita: ${error.message}`);
      return (data ?? []).length > 0;
    },
    async mesmoPixJaRegistrado(contatoId, valorCents, pagoEm) {
      const { data, error } = await admin
        .from("revenue_ledger")
        .select("id")
        .eq("organization_id", organizationId)
        .eq("contact_id", contatoId)
        .eq("provider", "manual")
        .eq("event_type", "charge")
        .eq("amount_cents", valorCents)
        .like("external_event_id", "manual-comprovante-%")
        .gte("occurred_at", new Date(pagoEm.getTime() - JANELA_DO_MESMO_PIX_MS).toISOString())
        .lte("occurred_at", new Date(pagoEm.getTime() + JANELA_DO_MESMO_PIX_MS).toISOString())
        .limit(1);
      if (error) throw new Error(`livro de receita: ${error.message}`);
      return (data ?? []).length > 0;
    },
    async pagoPelaStripe(contatoId, valorCents, janela) {
      const { data, error } = await admin
        .from("revenue_ledger")
        .select("metadata")
        .eq("organization_id", organizationId)
        .eq("contact_id", contatoId)
        .eq("provider", "stripe")
        .eq("event_type", "charge")
        .eq("amount_cents", valorCents)
        .eq("metadata->>metodo", "pix")
        .gte("occurred_at", janela.desde.toISOString())
        .lte("occurred_at", janela.ate.toISOString())
        .order("occurred_at", { ascending: false })
        .limit(1);
      if (error) throw new Error(`livro de receita: ${error.message}`);
      const venda = (data ?? [])[0] as { metadata: { produto?: string | null; conversa?: string | null } | null } | undefined;
      return venda ? { produto: venda.metadata?.produto ?? "uma compra", noApp: !venda.metadata?.conversa } : null;
    },
    async falasDesde(conversationId, desde) {
      const { data, error } = await admin
        .from("messages")
        .select("body, created_at")
        .eq("organization_id", organizationId)
        .eq("conversation_id", conversationId)
        .eq("direction", "outbound")
        .gte("created_at", desde.toISOString())
        .order("created_at", { ascending: true })
        .limit(500);
      if (error) throw new Error(`mensagens: ${error.message}`);
      return ((data ?? []) as Array<{ body: string | null; created_at: string }>).map((m) => ({ direction: "outbound", body: m.body ?? "", sent_at: m.created_at }));
    },
    registrar(contatoId, pagamento) {
      const deps = depsReaisDoPagamento(admin, {
        organizationId,
        requestId: randomUUID(),
        userId: null,
        // Quem fecha é o registro do valor no negócio, pelo fechamento do pagamento aprovado (`compra-cakto.ts`).
        fecharComoGanho: async () => true,
      });
      return registrarPagamentoRecebido(deps, { contatoId, pagamento, agora: new Date(), registradoPor: "conferido pelo comprovante" });
    },
  };
}

/**
 * A mídia mais nova que chegou depois da nossa última fala; sem ela, o comprovante mais novo de uma rodada anterior
 * (mídia com ID de Pix). 11/11/2026: com a IA sem saldo, o turno do comprovante falhou, a equipe respondeu à mão, e o
 * comprovante nunca mais foi conferido — a trava do "caiu" segurou a conversa e as vendas ficaram fora do faturamento.
 */
function midiaDaVez(mensagens: readonly FalaDaConversa[]): { texto: string; daRodada: boolean } {
  let daRodada = true;
  for (let i = mensagens.length - 1; i >= 0; i -= 1) {
    const m = mensagens[i]!;
    if (m.direction === "outbound") {
      daRodada = false;
      continue;
    }
    if (m.type !== "image" && m.type !== "document") continue;
    const texto = textoDaMidia(m.body ?? "");
    // Imagem da rodada ainda sem leitura não esconde o comprovante lido antes dela (28/11/2026: R$ 130 ficou "com a
    // equipe" porque a 2ª imagem nunca foi lida).
    if (daRodada && texto.trim() !== "") return { texto, daRodada };
    if (daRodada) continue;
    if (idDoPix(texto) !== null || pareceComprovante(texto)) return { texto, daRodada };
  }
  return { texto: "", daRodada: true };
}

export async function comprovanteDoTurno(
  deps: DepsDoComprovante,
  e: {
    contactId: string;
    conversationId: string;
    pricing: PricingConfig | null | undefined;
    /** `ai_agents.config` inteira: os produtos de pós-venda e do catálogo saem dela (`sugestoesDePagamento`). */
    config?: unknown;
    mensagens: readonly FalaDaConversa[];
    /** A entrada que o turno acabou de ler da pessoa (`entradaImediata`): ela pode pagar antes de a agente cobrar. */
    entradaDoTurnoCents?: number | null;
    /** O restante em aberto (`buscaRestanteCombinado`); só é lido quando chega comprovante sem cobrança na conversa. */
    restante?: () => Promise<number | null>;
    /** Chamado quando este comprovante está registrado (agora ou pela mesma imagem há pouco): o turno não cobra de novo. */
    aoConfirmar?: () => void;
    /**
     * Chamado quando o comprovante ficou em dúvida: o envio recusa dizer que caiu (`confirmaPagamentoEmDuvida`) e a equipe
     * é avisada na Central, para a venda não morrer em silêncio.
     */
    aoDuvidar?: (motivo: string) => void;
    agora: Date;
    log: Log;
  },
): Promise<string> {
  const principal = chavePrincipal(e.pricing);
  if (!principal || !e.pricing) return "";
  const pricing = e.pricing;
  let chave: NonNullable<typeof principal> = principal;
  try {
    const valoresDoPrincipal = [pricing.list_price_cents, ...(pricing.steps ?? []).map((s) => s.price_cents)];
    const midia = midiaDaVez(e.mensagens);
    const falas = [...((await deps.falasDesde?.(e.conversationId, new Date(e.agora.getTime() - VALIDADE_DA_COBRANCA_MS))) ?? []), ...e.mensagens];
    const cobrancas = cobrancasEnviadas(falas, chave);
    const restanteCents = cobrancas.length === 0 && pareceComprovante(midia.texto) ? ((await e.restante?.()) ?? null) : null;
    const conferirCom = (ch: NonNullable<typeof principal>, cobs: ReturnType<typeof cobrancasEnviadas>) =>
      conferirComprovante({
        texto: midia.texto,
        chave: ch,
        cobrancas: cobs,
        restanteCents,
        extras: extrasDaConfig(pricing),
        valoresDoPrincipal,
        entradas: [...entradasCombinadas(e.mensagens), ...(e.entradaDoTurnoCents ? [e.entradaDoTurnoCents] : [])],
        outrosProdutos: sugestoesDePagamento([e.config ?? { pricing }]).filter((s) => s.extra === undefined && !valoresDoPrincipal.includes(s.valor_cents)),
        agora: e.agora,
      });
    let conferencia = conferirCom(chave, cobrancas);
    // A CHAVE RESERVA (18/12/2026): o comprovante pode ser da outra chave da empresa (a do celular, ou a principal quando
    // a conversa passou para a reserva). Só troca quando a outra confere.
    if (conferencia.tipo === "nao_confere" && principal.reserva) {
      const outra = { ...principal.reserva, primary: true as const };
      const segunda = conferirCom(outra, cobrancasEnviadas(falas, outra));
      if (segunda.tipo !== "nao_confere" && segunda.tipo !== "nenhum") {
        chave = outra;
        conferencia = segunda;
      }
    }
    if (conferencia.tipo === "nao_confere" && pagouParaOutro(midia.texto, [principal, ...(principal.reserva ? [{ ...principal.reserva, primary: true as const }] : [])])) {
      conferencia = { tipo: "nao_confere", motivo: "o pagamento foi para outro recebedor, não para a empresa", outroRecebedor: true };
    }
    if (conferencia.tipo === "nenhum") return "";
    // Comprovante de rodada anterior: só a confirmação muda o turno. Já registrado ou em dúvida, a rodada dele já
    // respondeu (e a trava `comprovanteSemRegistro` segura o "caiu"); acusar de novo a cada mensagem não.
    if (!midia.daRodada && conferencia.tipo === "nao_confere") return "";
    // Quem comprou só pelo app não tem cobrança nossa na conversa, e o comprovante caía em dúvida. A venda já registrada
    // tira a dúvida; o que não está na Stripe segue para a equipe conferir.
    if (conferencia.tipo === "nao_confere") {
      for (const p of pagamentosPossiveis(midia.texto)) {
        const venda = (await deps.pagoPelaStripe?.(e.contactId, p.valorCents, janelaDaVenda(p.pagoEm, e.agora))) ?? null;
        if (venda === null) continue;
        e.log.info("comprovante sem cobrança na conversa é de Pix já registrado pela Stripe", { conversation_id: e.conversationId, valor_cents: p.valorCents });
        e.aoConfirmar?.();
        return venda.noApp ? blocoDaCompraNoApp(venda.produto) : "";
      }
    }
    if (conferencia.tipo !== "nao_confere") {
      const uso = await deps.lerUso(conferencia.idDoPix);
      if (uso !== null && !midia.daRodada) {
        if (uso.contactId === e.contactId) e.aoConfirmar?.();
        return "";
      }
      if (uso !== null) {
        const repeticaoDoTurno = uso.contactId === e.contactId && e.agora.getTime() - uso.criadoEm.getTime() < JANELA_DA_REPETICAO_DO_TURNO_MS;
        if (repeticaoDoTurno) {
          e.aoConfirmar?.();
          return "";
        }
        if (uso.contactId === e.contactId && e.agora.getTime() - uso.criadoEm.getTime() < JANELA_DO_REENVIO_MS) {
          e.log.info("comprovante reenviado de pagamento já registrado", { conversation_id: e.conversationId });
          e.aoConfirmar?.();
          return BLOCO_DO_COMPROVANTE_REENVIADO;
        }
        conferencia = {
          tipo: "nao_confere",
          motivo: uso.contactId === e.contactId ? "este comprovante já foi usado num atendimento anterior desta pessoa" : "este comprovante já foi usado por outro contato",
        };
      }
    }
    e.log.info("comprovante conferido", {
      conversation_id: e.conversationId,
      ...(midia.daRodada ? {} : { de_rodada_anterior: true }),
      resultado: conferencia.tipo,
      ...(conferencia.tipo === "nao_confere" ? { motivo: conferencia.motivo } : { valor_cents: conferencia.valorCents }),
    });
    if (conferencia.tipo === "nao_confere") {
      e.aoDuvidar?.(conferencia.motivo);
      return blocoDaConferencia(conferencia, chave, undefined, e.agora);
    }
    e.aoConfirmar?.();

    // O Pix já entrou pela Stripe. O gerado na conversa fica sem bloco: o turno já lê aquele pagamento e faz a entrega.
    const pelaStripe = (await deps.pagoPelaStripe?.(e.contactId, conferencia.valorCents, janelaDaVenda(conferencia.pagoEm, e.agora))) ?? null;
    if (pelaStripe !== null) {
      e.log.info("comprovante de Pix já registrado pela Stripe — sem registro em dobro", { conversation_id: e.conversationId, valor_cents: conferencia.valorCents });
      return pelaStripe.noApp && midia.daRodada ? blocoDaCompraNoApp(pelaStripe.produto) : "";
    }

    // O mesmo Pix já entrou por outro print dele (sem ID, ID cortado ou bem lido): confirma sem registrar de novo.
    if (await deps.mesmoPixJaRegistrado?.(e.contactId, conferencia.valorCents, conferencia.pagoEm)) {
      e.log.info("comprovante do mesmo Pix já registrado — sem registro em dobro", { conversation_id: e.conversationId, valor_cents: conferencia.valorCents });
      return "";
    }

    // Já registrado à mão pela equipe: confirma na conversa, sem registrar de novo.
    if (await deps.registradoAMao?.(e.contactId, conferencia.valorCents)) {
      e.log.info("comprovante já registrado à mão pela equipe — sem registro em dobro", { conversation_id: e.conversationId, valor_cents: conferencia.valorCents });
      return conferencia.tipo === "confere_produto" || conferencia.tipo === "confere_valor" ? blocoDaConferencia(conferencia, chave, undefined, e.agora) : "";
    }

    const base = {
      chave: chaveDoComprovante(conferencia.idDoPix),
      valor_cents: conferencia.valorCents,
      metodo: "pix" as const,
      pago_em: conferencia.pagoEm.toISOString(),
      // Valor parecido no mesmo dia é outra compra: o ID da transação já provou que é outro pagamento.
      confirmar_repetido: true,
    };
    if (conferencia.tipo === "confere_extra") {
      await deps.registrar(e.contactId, {
        ...base,
        produto: descricaoDaCobranca(conferencia.extra, conferencia.quantidade),
        iniciar_entrega: false,
        extra: slugDoExtra(conferencia.extra.name),
        ...(conferencia.quantidade > 1 ? { quantidade: conferencia.quantidade } : {}),
      } as PagamentoRecebido);
      return "";
    }
    if (conferencia.tipo === "confere_restante") {
      await deps.registrar(e.contactId, { ...base, produto: "Restante do trabalho", iniciar_entrega: false, extra: EXTRA_DO_RESTANTE } as PagamentoRecebido);
      return "";
    }
    if (conferencia.tipo === "confere_valor") {
      // O dinheiro entra no faturamento; o que liberar fica com a equipe. O produto da conversa vai no nome para a
      // venda contar na meta dele (04/12: 5 vendas do mês, R$ 364, fora de toda meta).
      // As cobranças avulsas entram na busca (16/12/2026): a Pergunta nova paga em duas vezes (R$ 20 + R$ 7) saía como
      // "Abertura do Coração", o trabalho citado antes na mesma conversa. Vale o nome citado por último.
      const nomes = [...(e.pricing.list_product_links ?? []).map((l) => l.name), ...extrasDaConfig(e.pricing).map((x) => x.name)];
      const citado = produtoCitado(e.mensagens, nomes);
      const produto = citado ? `${citado} (ver o que liberar)` : PRODUTO_DO_VALOR_SOLTO;
      await deps.registrar(e.contactId, { ...base, produto, iniciar_entrega: false } as PagamentoRecebido);
      return blocoDaConferencia(conferencia, chave, undefined, e.agora);
    }
    if (conferencia.tipo === "confere_produto") {
      // Avulsa do mesmo valor citada por último na conversa vence o produto do catálogo (20–21/12/2026: três Pix de R$ 27
      // da Mesa Só da Pergunta registrados como "Lua Nova do mês", o único produto de R$ 27 do catálogo).
      const avulsasNoValor = extrasDaConfig(e.pricing).filter((x) => totaisDoExtra(x).includes(conferencia.valorCents)).map((x) => x.name);
      const citadoNoValor = avulsasNoValor.length > 0 ? produtoCitado(e.mensagens, [conferencia.produto, ...avulsasNoValor]) : null;
      if (citadoNoValor !== null && citadoNoValor !== conferencia.produto) {
        await deps.registrar(e.contactId, { ...base, produto: `${citadoNoValor} (ver o que liberar)`, iniciar_entrega: false } as PagamentoRecebido);
        return blocoDaConferencia({ tipo: "confere_valor", valorCents: conferencia.valorCents, idDoPix: conferencia.idDoPix, pagoEm: conferencia.pagoEm }, chave, undefined, e.agora);
      }
      // Produto do catálogo pago pela chave começa a entrega pelo fluxo dele, como a compra pelo link. 04/12/2026: o Aroldo
      // pagou a Oração dos Sonhos (R$ 35), ouviu "ela é sua" e a imagem da oração nunca saiu.
      const r = await deps.registrar(e.contactId, { ...base, produto: conferencia.produto, iniciar_entrega: true } as PagamentoRecebido);
      return blocoDaConferencia(conferencia, chave, { produto: conferencia.produto, entregaSozinha: r.resultado === "registrado" && r.entrega === "iniciada" }, e.agora);
    }
    const produto = produtoCitado(e.mensagens, (e.pricing.list_product_links ?? []).map((l) => l.name)) ?? "Trabalho espiritual";
    const r = await deps.registrar(e.contactId, { ...base, produto, iniciar_entrega: true } as PagamentoRecebido);
    return blocoDaConferencia(conferencia, chave, { produto, entregaSozinha: r.resultado === "registrado" && r.entrega === "iniciada" }, e.agora);
  } catch (err) {
    e.log.warn("não consegui conferir o comprovante — segue pela equipe", {
      conversation_id: e.conversationId,
      error: (err instanceof Error ? err.message : String(err)).slice(0, 160),
    });
    return "";
  }
}
