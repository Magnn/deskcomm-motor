"use client";
/**
 * A aba "Preço": o valor real, o valor de referência e até onde a agente pode negociar.
 *
 * Três coisas que a tela existe para deixar visíveis:
 *  - o degrau de negociação carrega COMO se paga aquele valor (cupom ou link): a agente não
 *    muda o que o checkout cobra, então um valor sem forma de pagar não pode ser oferecido;
 *  - o ÚLTIMO degrau é o mínimo, e a trava de promessas veta qualquer mensagem que cite
 *    valor abaixo dele;
 *  - o valor de referência só entra com a confirmação de que é um preço real da oferta — um
 *    "de R$ X por R$ Y" cujo X nunca foi cobrado é desconto falso.
 *
 * A configuração mora em `ai_agents.config.pricing` e vale no PRÓXIMO turno, sem publicar.
 */
import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { lerCatalogo } from "@/lib/catalogo/tipos";
import {
  ESPERA_PADRAO_DO_POS_VENDA_H,
  MAX_DEGRAUS,
  pisoEmCentavos,
  pricingSchema,
  pricingTolerante,
  reais,
  type PricingConfig,
} from "@/lib/preco/tipos";

interface Props {
  agentId: string;
  /** `ai_agents.config` como veio do banco. */
  config: Record<string, unknown> | null | undefined;
  readOnly?: boolean;
}

interface DegrauNaTela {
  preco: string;
  cupom: string;
  link: string;
  /** Um link por produto, uma linha cada: "Nome | https://…". */
  links: string;
}

interface Formulario {
  enabled: boolean;
  venda: string;
  referencia: string;
  referenciaReal: boolean;
  degraus: DegrauNaTela[];
  posVenda: PosVendaNaTela;
  /** Os links do valor de venda, um por produto, uma linha cada: "Nome | https://…". */
  linksDaVenda: string;
  /** Preço fixo para quem escreve de fora do Brasil. Vazio = não vende nessa moeda. */
  euro: string;
  dolar: string;
  /** As cobranças avulsas, uma linha cada: "Nome | valor | quando cobrar". */
  extras: string;
  /** Relatório sob medida de cada cobrança (por nome) e o modelo que o escreve: sem campo na tela, atravessam o formulário intactos. */
  relatorios?: Record<string, NonNullable<NonNullable<PricingConfig["extras"]>[number]["report"]>>;
  modeloDoRelatorio?: string;
  /** Se cada cobrança (por nome) abre uma nova leitura de 3 cartas: sem campo na tela, atravessa o formulário intacto. */
  abreLeitura?: Record<string, boolean>;
  /** Cobrança só pelo provedor conectado: ainda sem controle na tela, atravessa o formulário intacta. */
  soPeloProvedor?: boolean;
  /** Depoimentos em áudio enviados depois do preço: ainda sem campo na tela, atravessam o formulário intactos. */
  provas?: PricingConfig["social_proof"];
  /** Quantas respostas de graça depois da oferta. Vazio = sem limite. */
  respostasGratuitas: string;
  /** Vendas que cada produto deve fazer no mês (desempata a oferta). Vazio = sem meta. */
  metaDoMes: string;
  /** Meta própria de alguns produtos, uma por linha: "Nome: 100". */
  metasPorProduto: string;
  /** A chave Pix da empresa e o nome de quem recebe. Os dois vazios = sem chave. */
  chavePix: string;
  nomeDaChavePix: string;
  /** Portas de entrada: leitura grátis só na primeira vez, a cobrança que é a Leitura Completa, indicação vai direto ao trabalho. */
  portaSoPrimeira: boolean;
  portaCompleta: string;
  portaIndicacao: boolean;
  /** Nome do teste do passo menor; vazio = desligado. Ligar cria um nome novo (novo sorteio); o mesmo nome mantém o sorteio. */
  testePassoMenor: string;
  /** Campos da configuração que esta tela não mostra: vão e voltam como vieram. */
  cidadeDaChavePix?: string | undefined;
  /** A chave é a forma principal de receber Pix: nada passa pelo provedor. */
  chavePixPrincipal?: boolean;
  entradaMinima?: number | undefined;
}

interface PosVendaNaTela {
  ligado: boolean;
  preco: string;
  horas: string;
  /** Um link por produto, uma linha cada: "Nome | https://…". */
  links: string;
  /** As ofertas seguintes não têm campo nesta tela: vão e voltam como vieram, para salvar não apagá-las. */
  seguintes?: NonNullable<PricingConfig["post_sale"]>["next_offers"];
}

const POS_VENDA_VAZIO: PosVendaNaTela = { ligado: false, preco: "", horas: String(ESPERA_PADRAO_DO_POS_VENDA_H), links: "" };

const emCentavos = (texto: string): number | null => {
  const limpo = texto.trim().replace(/^R\$\s*/i, "").replace(/\./g, "").replace(",", ".");
  if (limpo === "") return null;
  const n = Number(limpo);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};

const emTexto = (centavos: number | undefined): string =>
  centavos === undefined ? "" : (centavos / 100).toFixed(2).replace(".", ",");

function formularioInicial(config: Props["config"]): Formulario {
  const bruto = (config as { pricing?: unknown } | null | undefined)?.pricing;
  // Tolerante como o atendimento: um extra inválido não pode apagar a configuração inteira da tela.
  const lido = pricingTolerante(bruto);
  if (lido === null) {
    return { enabled: false, venda: "", referencia: "", referenciaReal: false, degraus: [], posVenda: POS_VENDA_VAZIO, linksDaVenda: "", euro: "", dolar: "", extras: "", respostasGratuitas: "", metaDoMes: "", metasPorProduto: "", chavePix: "", nomeDaChavePix: "", portaSoPrimeira: false, portaCompleta: "", portaIndicacao: false, testePassoMenor: "" };
  }
  const c = lido.pricing;
  return {
    enabled: c.enabled,
    venda: emTexto(c.list_price_cents),
    referencia: emTexto(c.anchor_price_cents),
    referenciaReal: c.anchor_is_real === true,
    degraus: c.steps.map((s) => ({
      preco: emTexto(s.price_cents),
      cupom: s.coupon_code ?? "",
      link: s.payment_url ?? "",
      links: (s.product_links ?? []).map((l) => `${l.name} | ${l.url}`).join("\n"),
    })),
    posVenda: c.post_sale
      ? {
          ligado: c.post_sale.enabled,
          preco: emTexto(c.post_sale.price_cents),
          horas: String(c.post_sale.wait_hours),
          links: c.post_sale.product_links.map((l) => `${l.name} | ${l.url}`).join("\n"),
          ...(c.post_sale.next_offers ? { seguintes: c.post_sale.next_offers } : {}),
        }
      : POS_VENDA_VAZIO,
    linksDaVenda: (c.list_product_links ?? []).map((l) => `${l.name} | ${l.url}`).join("\n"),
    euro: emTexto(c.international_prices?.find((p) => p.currency === "EUR")?.price_cents),
    dolar: emTexto(c.international_prices?.find((p) => p.currency === "USD")?.price_cents),
    respostasGratuitas: c.free_replies_after_offer === undefined ? "" : String(c.free_replies_after_offer),
    metaDoMes: c.meta_mensal_por_produto === undefined ? "" : String(c.meta_mensal_por_produto),
    metasPorProduto: Object.entries(c.metas_por_produto ?? {}).map(([n, v]) => `${n}: ${v}`).join("\n"),
    chavePix: c.pix_key?.key ?? "",
    nomeDaChavePix: c.pix_key?.holder ?? "",
    portaSoPrimeira: c.portas_de_entrada?.leitura_gratis_so_primeira === true,
    portaCompleta: c.portas_de_entrada?.leitura_completa ?? "",
    portaIndicacao: c.portas_de_entrada?.indicacao_trabalho_direto === true,
    testePassoMenor: c.teste_passo_menor ?? "",
    ...(c.pix_key?.city ? { cidadeDaChavePix: c.pix_key.city } : {}),
    chavePixPrincipal: c.pix_key?.primary === true,
    ...(c.min_down_payment_cents !== undefined ? { entradaMinima: c.min_down_payment_cents } : {}),
    ...((c.extras ?? []).some((e) => e.report) ? { relatorios: Object.fromEntries((c.extras ?? []).flatMap((e) => (e.report ? [[e.name, e.report]] : []))) } : {}),
    ...(c.report_model !== undefined ? { modeloDoRelatorio: c.report_model } : {}),
    ...((c.extras ?? []).some((e) => e.opens_reading !== undefined)
      ? { abreLeitura: Object.fromEntries((c.extras ?? []).flatMap((e) => (e.opens_reading !== undefined ? [[e.name, e.opens_reading]] : []))) }
      : {}),
    ...(c.provider_only_checkout !== undefined ? { soPeloProvedor: c.provider_only_checkout } : {}),
    ...(c.social_proof ? { provas: c.social_proof } : {}),
    extras: (c.extras ?? []).map((e) => `${e.name} | ${emTexto(e.price_cents)} | ${e.when}${e.valid_days ? ` | ${e.valid_days}` : ""}${e.delivery ? ` | entrega: ${e.delivery}` : ""}${e.team_delivers ? " | equipe entrega" : ""}${e.reading_cards ? ` | cartas: ${e.reading_cards}` : ""}${e.themes?.length ? ` | palavras: ${e.themes.join(", ")}` : ""}${e.quantity_prices?.length ? ` | quantidade: ${e.quantity_prices.map((q) => `${q.quantity}=${emTexto(q.price_cents)}`).join("; ")}` : ""}`).join("\n"),
  };
}

/** "Nome | https://…" por linha. Linha sem o separador é erro, não link perdido em silêncio. */
function lerLinksPorProduto(texto: string): { links: { name: string; url: string }[] } | { erro: string } {
  const links: { name: string; url: string }[] = [];
  for (const linha of texto.split("\n")) {
    if (linha.trim() === "") continue;
    const corte = linha.indexOf("|");
    if (corte < 0) return { erro: "Cada linha dos links por trabalho deve ser: Nome | https://…" };
    links.push({ name: linha.slice(0, corte).trim(), url: linha.slice(corte + 1).trim() });
  }
  return { links };
}

/** O que o servidor recebe. `null` + mensagem quando a tela ainda não tem o que mandar. */
function paraCorpo(f: Formulario): { corpo: PricingConfig } | { erro: string } {
  const venda = emCentavos(f.venda);
  if (venda === null) return { erro: "Informe o valor de venda." };
  const referencia = emCentavos(f.referencia);
  const steps = [];
  for (const d of f.degraus) {
    const preco = emCentavos(d.preco);
    if (preco === null) return { erro: "Informe o valor de cada degrau." };
    const porProduto = lerLinksPorProduto(d.links);
    if ("erro" in porProduto) return { erro: porProduto.erro };
    steps.push({
      price_cents: preco,
      ...(d.cupom.trim() !== "" ? { coupon_code: d.cupom.trim() } : {}),
      ...(d.link.trim() !== "" ? { payment_url: d.link.trim() } : {}),
      ...(porProduto.links.length > 0 ? { product_links: porProduto.links } : {}),
    });
  }
  // Pós-venda: seção vazia e desligada não vai ao servidor; preenchida, vai mesmo desligada,
  // para a pessoa não perder o que digitou ao desligar.
  let posVenda: PricingConfig["post_sale"];
  const pv = f.posVenda;
  if (pv.ligado || pv.preco.trim() !== "" || pv.links.trim() !== "") {
    const preco = emCentavos(pv.preco);
    if (preco === null) return { erro: "Informe o valor da oferta de pós-venda." };
    const horas = Number(pv.horas.trim() === "" ? ESPERA_PADRAO_DO_POS_VENDA_H : pv.horas);
    if (!Number.isInteger(horas) || horas < 0) return { erro: "A espera do pós-venda é um número inteiro de horas." };
    const porProduto = lerLinksPorProduto(pv.links);
    if ("erro" in porProduto) return { erro: porProduto.erro };
    if (porProduto.links.length === 0) return { erro: "Informe ao menos um link para a oferta de pós-venda." };
    posVenda = {
      enabled: pv.ligado,
      price_cents: preco,
      wait_hours: horas,
      product_links: porProduto.links,
      ...(pv.seguintes ? { next_offers: pv.seguintes } : {}),
    };
  }
  const daVenda = lerLinksPorProduto(f.linksDaVenda);
  if ("erro" in daVenda) return { erro: daVenda.erro };
  const internacionais: NonNullable<PricingConfig["international_prices"]> = [];
  for (const [currency, texto] of [["EUR", f.euro], ["USD", f.dolar]] as const) {
    if (texto.trim() === "") continue;
    const preco = emCentavos(texto);
    if (preco === null) return { erro: "Confira o valor para quem escreve de fora do Brasil." };
    internacionais.push({ currency, price_cents: preco });
  }
  if (internacionais.length > 0 && daVenda.links.length === 0) {
    return { erro: "Para vender em euro ou dólar, informe os links do valor de venda: é por eles que a cobrança na outra moeda é criada." };
  }
  const extras: NonNullable<PricingConfig["extras"]> = [];
  for (const linha of f.extras.split("\n")) {
    if (linha.trim() === "") continue;
    const todas = linha.split("|").map((p) => p.trim());
    // "entrega: …" em qualquer posição é o como entregar depois de pago; o resto segue a ordem de sempre.
    const entrega = todas.find((p) => /^entrega\s*:/i.test(p))?.replace(/^entrega\s*:\s*/i, "") ?? "";
    // "quantidade: 2=10,00; 3=15,00" é o preço fechado por quantidade, também em qualquer posição.
    const porQuantidade = todas.find((p) => /^quantidade\s*:/i.test(p))?.replace(/^quantidade\s*:\s*/i, "") ?? "";
    const quantity_prices: NonNullable<NonNullable<PricingConfig["extras"]>[number]["quantity_prices"]> = [];
    for (const par of porQuantidade.split(";").map((p) => p.trim()).filter(Boolean)) {
      const [quantos, valor] = par.split("=").map((p) => p.trim());
      const cents = emCentavos(valor ?? "");
      if (!/^(?:[2-9]|10)$/.test(quantos ?? "") || cents === null) return { erro: "O preço por quantidade deve ser: quantidade: 2=10,00; 3=15,00 (de 2 a 10 unidades)." };
      quantity_prices.push({ quantity: Number(quantos), price_cents: cents });
    }
    // "equipe entrega" em qualquer posição: quem entrega é a equipe, e o pagamento abre um aviso na Central.
    const equipeEntrega = todas.some((p) => /^equipe entrega$/i.test(p));
    // "palavras: esfriou, sumiu, meu filho" em qualquer posição: o que ela diz quando esta é a cobrança do tema dela.
    const palavras = (todas.find((p) => /^palavras\s*:/i.test(p))?.replace(/^palavras\s*:\s*/i, "") ?? "")
      .split(",").map((p) => p.trim()).filter((p) => p.length >= 2);
    if (palavras.some((p) => p.length > 40) || palavras.length > 30) return { erro: "As palavras da cobrança vão separadas por vírgula: até 30, cada uma com até 40 letras." };
    // "cartas: 5" em qualquer posição: a leitura que esta cobrança abre tem 5 cartas (de 3 a 7).
    const cartasTexto = todas.find((p) => /^cartas\s*:/i.test(p))?.replace(/^cartas\s*:\s*/i, "");
    if (cartasTexto !== undefined && !/^[3-7]$/.test(cartasTexto)) return { erro: "As cartas da leitura de uma cobrança vão de 3 a 7: cartas: 5" };
    const partes = todas.filter((p) => !/^(?:entrega|quantidade|palavras|cartas)\s*:/i.test(p) && !/^equipe entrega$/i.test(p));
    const preco = emCentavos(partes[1] ?? "");
    if (partes.length < 3 || preco === null) return { erro: "Cada cobrança à parte deve ser: Nome | valor | quando cobrar" };
    // Um número inteiro no fim da linha é o período em dias ("… | 30"); sem ele, a cobrança vale uma entrega.
    const ultima = partes[partes.length - 1] ?? "";
    const temDias = partes.length >= 4 && /^\d{1,3}$/.test(ultima);
    extras.push({
      name: partes[0] ?? "",
      price_cents: preco,
      when: partes.slice(2, temDias ? -1 : undefined).join(" | "),
      ...(temDias ? { valid_days: Number(ultima) } : {}),
      ...(entrega.length >= 5 ? { delivery: entrega } : {}),
      ...(quantity_prices.length > 0 ? { quantity_prices } : {}),
      ...(f.relatorios?.[partes[0] ?? ""] ? { report: f.relatorios[partes[0] ?? ""] } : {}),
      ...(f.abreLeitura?.[partes[0] ?? ""] !== undefined ? { opens_reading: f.abreLeitura[partes[0] ?? ""] } : {}),
      ...(equipeEntrega ? { team_delivers: true } : {}),
      ...(palavras.length > 0 ? { themes: palavras } : {}),
      // Cartas só valem em cobrança que abre leitura: marcar as cartas é dizer que ela abre.
      ...(cartasTexto !== undefined ? { reading_cards: Number(cartasTexto), opens_reading: f.abreLeitura?.[partes[0] ?? ""] ?? true } : {}),
    });
  }
  const gratuitas = f.respostasGratuitas.trim() === "" ? null : Number(f.respostasGratuitas);
  if (gratuitas !== null && (!Number.isInteger(gratuitas) || gratuitas < 1 || gratuitas > 20)) {
    return { erro: "O limite de respostas gratuitas é um número inteiro de 1 a 20, ou em branco para não limitar." };
  }
  const temChave = f.chavePix.trim() !== "" || f.nomeDaChavePix.trim() !== "";
  if (temChave && (f.chavePix.trim() === "" || f.nomeDaChavePix.trim() === "")) {
    return { erro: "Para usar a chave Pix da empresa, informe a chave e o nome de quem recebe." };
  }
  if (f.portaCompleta.trim() !== "" && !extras.some((e) => e.name.trim().toLowerCase() === f.portaCompleta.trim().toLowerCase())) {
    return { erro: "A Leitura Completa das portas de entrada precisa ser o nome de uma cobrança à parte." };
  }
  const metaDoMes = f.metaDoMes.trim() === "" ? null : Number(f.metaDoMes);
  if (metaDoMes !== null && (!Number.isInteger(metaDoMes) || metaDoMes < 1 || metaDoMes > 100_000)) {
    return { erro: "A meta do mês é um número inteiro de vendas por produto, ou em branco para não usar meta." };
  }
  const metasPorProduto: Record<string, number> = {};
  for (const linha of f.metasPorProduto.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const m = /^(.+?)\s*[:|]\s*(\d+)$/.exec(linha);
    if (!m || Number(m[2]) < 1 || Number(m[2]) > 100_000) {
      return { erro: `Meta por produto: escreva "Nome: número", uma por linha. Não entendi "${linha}".` };
    }
    metasPorProduto[m[1]!.trim()] = Number(m[2]);
  }
  if (metaDoMes === null && Object.keys(metasPorProduto).length > 0) {
    return { erro: "Preencha a meta do mês de todos os produtos antes das metas próprias." };
  }
  const candidato = {
    enabled: f.enabled,
    list_price_cents: venda,
    ...(referencia !== null ? { anchor_price_cents: referencia, anchor_is_real: f.referenciaReal } : {}),
    ...(daVenda.links.length > 0 ? { list_product_links: daVenda.links } : {}),
    ...(internacionais.length > 0 ? { international_prices: internacionais } : {}),
    ...(extras.length > 0 ? { extras } : {}),
    ...(gratuitas !== null ? { free_replies_after_offer: gratuitas } : {}),
    ...(metaDoMes !== null ? { meta_mensal_por_produto: metaDoMes } : {}),
    ...(Object.keys(metasPorProduto).length > 0 ? { metas_por_produto: metasPorProduto } : {}),
    ...(f.entradaMinima !== undefined ? { min_down_payment_cents: f.entradaMinima } : {}),
    ...(f.modeloDoRelatorio !== undefined ? { report_model: f.modeloDoRelatorio } : {}),
    ...(f.soPeloProvedor !== undefined ? { provider_only_checkout: f.soPeloProvedor } : {}),
    ...(f.testePassoMenor.trim() !== "" ? { teste_passo_menor: f.testePassoMenor.trim() } : {}),
    ...(f.provas ? { social_proof: f.provas } : {}),
    ...(f.portaSoPrimeira || f.portaIndicacao || f.portaCompleta.trim() !== ""
      ? {
          portas_de_entrada: {
            leitura_gratis_so_primeira: f.portaSoPrimeira,
            indicacao_trabalho_direto: f.portaIndicacao,
            ...(f.portaCompleta.trim() !== "" ? { leitura_completa: f.portaCompleta.trim() } : {}),
          },
        }
      : {}),
    ...(temChave
      ? { pix_key: { key: f.chavePix.trim(), holder: f.nomeDaChavePix.trim(), ...(f.cidadeDaChavePix ? { city: f.cidadeDaChavePix } : {}), ...(f.chavePixPrincipal ? { primary: true } : {}) } }
      : {}),
    steps,
    ...(posVenda !== undefined ? { post_sale: posVenda } : {}),
  };
  const r = pricingSchema.safeParse(candidato);
  if (!r.success) return { erro: r.error.issues[0]?.message ?? "Confira os valores." };
  return { corpo: r.data };
}

export function PrecoDoAgente({ agentId, config, readOnly }: Props) {
  const t = useT();
  const qc = useQueryClient();
  const [form, setForm] = React.useState<Formulario>(() => formularioInicial(config));
  const [salvando, setSalvando] = React.useState(false);
  const patch = (p: Partial<Formulario>) => setForm((f) => ({ ...f, ...p }));
  const mudaDegrau = (i: number, p: Partial<DegrauNaTela>) =>
    setForm((f) => ({ ...f, degraus: f.degraus.map((d, j) => (j === i ? { ...d, ...p } : d)) }));

  const previa = paraCorpo(form);
  const piso = "corpo" in previa ? pisoEmCentavos(previa.corpo) : null;

  const salvar = async () => {
    const r = paraCorpo(form);
    if ("erro" in r) {
      toast.error(t(r.erro));
      return;
    }
    setSalvando(true);
    try {
      await apiClient.put(`/api/v1/ai/agents/${agentId}/pricing`, r.corpo);
      await qc.invalidateQueries({ queryKey: ["ai", "agents"] });
      toast.success(
        form.enabled
          ? t("Preço salvo. Vale a partir da próxima conversa.")
          : t("Negociação desligada. A agente volta a não dar desconto."),
      );
    } catch (err) {
      showApiError(err);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="flex flex-col gap-4" data-testid="preco-do-agente">
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-medium">{t("Preço e negociação")}</h2>
            <p className="max-w-2xl text-sm text-muted-foreground">
              {t(
                "Defina o valor de venda e, se quiser, até onde a agente pode negociar. Sem isto ligado, ela não dá desconto. Vale a partir da próxima conversa, sem publicar versão.",
              )}
            </p>
          </div>
          <Switch
            checked={form.enabled}
            onCheckedChange={(v) => patch({ enabled: v })}
            disabled={readOnly}
            aria-label={t("Usar esta política de preço")}
          />
        </div>
      </Card>

      <Card className="flex flex-col gap-3 p-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="preco-venda">{t("Valor de venda (R$)")}</Label>
            <Input
              id="preco-venda"
              inputMode="decimal"
              placeholder="130,00"
              value={form.venda}
              onChange={(e) => patch({ venda: e.target.value })}
              disabled={readOnly}
            />
            <p className="text-xs text-muted-foreground">{t("É o que o link de pagamento cobra.")}</p>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="preco-referencia">{t("Valor de referência (R$, opcional)")}</Label>
            <Input
              id="preco-referencia"
              inputMode="decimal"
              placeholder="260,00"
              value={form.referencia}
              onChange={(e) => patch({ referencia: e.target.value })}
              disabled={readOnly}
            />
            <p className="text-xs text-muted-foreground">
              {t("O preço cheio. A agente o cita uma vez, como “valor de referência”, sem prazo nem pressão.")}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="preco-links-da-venda">{t("Links do valor de venda (uma linha por produto: Nome | https://…)")}</Label>
          <Textarea
            id="preco-links-da-venda"
            rows={3}
            placeholder={t("Nome do trabalho | https://…")}
            value={form.linksDaVenda}
            onChange={(e) => patch({ linksDaVenda: e.target.value })}
            disabled={readOnly}
          />
          <p className="text-xs text-muted-foreground">
            {t("Com eles o sistema sabe que link cobra o valor de venda: é o que permite mandar o Pix na conversa e cobrar em outra moeda.")}
          </p>
        </div>

        {form.referencia.trim() !== "" ? (
          <label className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={form.referenciaReal}
              onChange={(e) => patch({ referenciaReal: e.target.checked })}
              disabled={readOnly}
            />
            <span>
              {t(
                "Confirmo que este é um preço real da oferta (já praticado ou vendido por este valor). Um “de R$ X por R$ Y” em que o X nunca foi cobrado é desconto falso e pode ser publicidade enganosa.",
              )}
            </span>
          </label>
        ) : null}
      </Card>

      <Card className="flex flex-col gap-3 p-4">
        <div className="space-y-1">
          <h2 className="text-base font-medium">{t("Negociação em degraus")}</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t(
              "A agente só oferece desconto se a pessoa pedir ou disser que está caro, e um degrau por vez, na ordem. Cada degrau precisa dizer como se paga aquele valor: um cupom do checkout ou um link que já cobra o valor. O último degrau é o mínimo.",
            )}
          </p>
        </div>

        {form.degraus.map((d, i) => (
          <div key={i} className="grid gap-2 rounded-md border p-3 md:grid-cols-[8rem_1fr_1fr_auto]">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`degrau-preco-${i}`}>{t("Valor (R$)")}</Label>
              <Input
                id={`degrau-preco-${i}`}
                inputMode="decimal"
                value={d.preco}
                onChange={(e) => mudaDegrau(i, { preco: e.target.value })}
                disabled={readOnly}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`degrau-cupom-${i}`}>{t("Cupom no checkout")}</Label>
              <Input
                id={`degrau-cupom-${i}`}
                placeholder="CUPOM110"
                value={d.cupom}
                onChange={(e) => mudaDegrau(i, { cupom: e.target.value })}
                disabled={readOnly}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`degrau-link-${i}`}>{t("ou link que cobra este valor")}</Label>
              <Input
                id={`degrau-link-${i}`}
                placeholder="https://…"
                value={d.link}
                onChange={(e) => mudaDegrau(i, { link: e.target.value })}
                disabled={readOnly}
              />
            </div>
            <div className="flex items-end">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={readOnly}
                onClick={() => patch({ degraus: form.degraus.filter((_, j) => j !== i) })}
              >
                {t("Remover")}
              </Button>
            </div>
            <div className="flex flex-col gap-1 md:col-span-4">
              <Label htmlFor={`degrau-links-${i}`}>{t("ou um link por trabalho (uma linha cada: Nome | https://…)")}</Label>
              <Textarea
                id={`degrau-links-${i}`}
                rows={3}
                placeholder={t("Nome do trabalho | https://…")}
                value={d.links}
                onChange={(e) => mudaDegrau(i, { links: e.target.value })}
                disabled={readOnly}
              />
            </div>
            {i === form.degraus.length - 1 ? (
              <p className="text-xs text-muted-foreground md:col-span-4">{t("Este é o mínimo: a agente nunca desce dele.")}</p>
            ) : null}
          </div>
        ))}

        <p className="text-xs text-muted-foreground">
          {t("Dica: um degrau só (o mínimo) funciona melhor que vários — com vários, a agente às vezes pula os intermediários.")}
        </p>

        {form.degraus.length < MAX_DEGRAUS ? (
          <div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={readOnly}
              onClick={() => patch({ degraus: [...form.degraus, { preco: "", cupom: "", link: "", links: "" }] })}
            >
              {t("Adicionar degrau")}
            </Button>
          </div>
        ) : null}

        <div className="flex items-start gap-3">
          <Switch
            id="preco-teste-passo-menor"
            checked={form.testePassoMenor !== ""}
            onCheckedChange={(v) => patch({ testePassoMenor: v ? `passo-menor-${new Date().toISOString().slice(0, 10)}` : "" })}
            disabled={readOnly || form.degraus.length === 0}
          />
          <div className="space-y-0.5">
            <Label htmlFor="preco-teste-passo-menor">{t("Testar o passo menor no lugar do desconto")}</Label>
            <p className="max-w-2xl text-sm text-muted-foreground">
              {t("Metade das pessoas, por sorteio, não ouve os degraus: onde o desconto viria, a agente guarda o trabalho no valor de venda e oferece uma cobrança à parte do assunto dela. A outra metade segue na escada, para comparar a receita.")}
            </p>
          </div>
        </div>

        <p className="text-sm" data-testid="resumo-do-preco">
          {piso !== null
            ? `${t("Mínimo que a agente aceita:")} ${reais(piso)}.`
            : t("Preencha os valores para ver o mínimo que a agente aceita.")}
        </p>
      </Card>

      <Card className="flex flex-col gap-3 p-4" data-testid="cobrancas-a-parte">
        <div className="space-y-1">
          <h2 className="text-base font-medium">{t("Cobranças à parte")}</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t(
              "O que a agente cobra além do produto principal: uma pergunta nova, um acompanhamento mais próximo. Ela diz o valor, manda o Pix na conversa e só atende depois de pago. Vale depois que a oferta principal foi apresentada. Precisa da Stripe conectada em Configurações › Pagamentos.",
            )}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="preco-extras">{t("Uma linha por cobrança: Nome | valor | quando cobrar | dias que vale (opcional) | entrega: como entregar depois de pago (opcional) | quantidade: 2=10,00; 3=15,00 (opcional) | equipe entrega (opcional: quem entrega é a equipe, e o pagamento abre um aviso na Central) | palavras: esfriou, sumiu, meu filho (opcional: o que ela diz quando esta é a cobrança do tema dela, separado por vírgula)")}</Label>
          <Textarea
            id="preco-extras"
            rows={4}
            placeholder={t("Pergunta nova | 15,00 | a pessoa pede outra pergunta ou outro assunto depois da leitura gratuita.")}
            value={form.extras}
            onChange={(e) => patch({ extras: e.target.value })}
            disabled={readOnly}
          />
        </div>
      </Card>

      <Card className="flex flex-col gap-3 p-4" data-testid="chave-pix-da-empresa">
        <div className="space-y-1">
          <h2 className="text-base font-medium">{t("Chave Pix da empresa")}</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t(
              "Para quem pede o número da chave ou não consegue pagar pelo código. A agente manda o Pix copia e cola já com o valor, gerado da sua chave: o dinheiro cai direto na sua conta. Este pagamento não confirma sozinho: confira o comprovante no extrato e use Registrar pagamento na conversa para liberar a entrega.",
            )}
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="preco-chave-pix">{t("Chave Pix (CNPJ, CPF, telefone, e-mail ou aleatória)")}</Label>
            <Input id="preco-chave-pix" value={form.chavePix} onChange={(e) => patch({ chavePix: e.target.value })} disabled={readOnly} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="preco-nome-da-chave">{t("Nome de quem recebe, como aparece no banco")}</Label>
            <Input id="preco-nome-da-chave" value={form.nomeDaChavePix} onChange={(e) => patch({ nomeDaChavePix: e.target.value })} disabled={readOnly} />
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Switch
            id="preco-chave-principal"
            checked={form.chavePixPrincipal === true}
            onCheckedChange={(v) => patch({ chavePixPrincipal: v })}
            disabled={readOnly}
          />
          <div className="space-y-0.5">
            <Label htmlFor="preco-chave-principal">{t("Usar esta chave como forma principal de receber")}</Label>
            <p className="max-w-2xl text-sm text-muted-foreground">
              {t("Todo Pix em reais sai por esta chave. O cartão continua pelo link da Stripe, com o da Cakto de reserva. Cada Pix precisa do comprovante conferido e de Registrar pagamento para a entrega começar.")}
            </p>
          </div>
        </div>
      </Card>

      <Card className="flex flex-col gap-3 p-4" data-testid="preco-portas-de-entrada">
        <div className="space-y-1">
          <h2 className="text-base font-medium">{t("Portas de entrada")}</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("Como começa a conversa de quem ainda não comprou. Quem já comprou segue o atendimento de cliente da casa.")}
          </p>
        </div>
        <div className="flex items-start gap-3">
          <Switch id="preco-porta-primeira" checked={form.portaSoPrimeira} onCheckedChange={(v) => patch({ portaSoPrimeira: v })} disabled={readOnly} />
          <div className="space-y-0.5">
            <Label htmlFor="preco-porta-primeira">{t("Leitura grátis só na primeira vez")}</Label>
            <p className="max-w-2xl text-sm text-muted-foreground">
              {t("Quem já teve a leitura grátis com a empresa, em qualquer número, não ganha outra: a agente oferece a Leitura Completa.")}
            </p>
          </div>
        </div>
        <div className="flex max-w-md flex-col gap-1">
          <Label htmlFor="preco-porta-completa">{t("Leitura Completa (nome de uma cobrança à parte)")}</Label>
          <Input id="preco-porta-completa" placeholder="Leitura Completa" value={form.portaCompleta} onChange={(e) => patch({ portaCompleta: e.target.value })} disabled={readOnly} />
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("A leitura maior, vendida já no começo para quem pergunta o valor. Na cobrança, escreva cartas: 5 para dizer quantas cartas ela abre.")}
          </p>
        </div>
        <div className="flex items-start gap-3">
          <Switch id="preco-porta-indicacao" checked={form.portaIndicacao} onCheckedChange={(v) => patch({ portaIndicacao: v })} disabled={readOnly} />
          <div className="space-y-0.5">
            <Label htmlFor="preco-porta-indicacao">{t("Quem vem por indicação ouve o trabalho direto")}</Label>
            <p className="max-w-2xl text-sm text-muted-foreground">
              {t("Quando a pessoa diz que foi indicada, a agente apresenta o trabalho sem abrir as cartas antes. A leitura grátis continua se ela pedir.")}
            </p>
          </div>
        </div>
      </Card>

      <Card className="flex flex-col gap-3 p-4" data-testid="conversa-gratuita">
        <div className="space-y-1">
          <h2 className="text-base font-medium">{t("Conversa gratuita depois da oferta")}</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t(
              "Quantas vezes a agente responde de graça a quem já ouviu a oferta, não comprou e fala de outro assunto. Passado o limite, ela responde uma vez, curto, com o que está à venda. Falar de pagamento, valor ou data nunca conta, e quem dá sinal de risco é sempre atendido. Em branco, não há limite.",
            )}
          </p>
        </div>
        <div className="flex max-w-xs flex-col gap-1">
          <Label htmlFor="preco-gratuitas">{t("Respostas gratuitas depois da oferta")}</Label>
          <Input
            id="preco-gratuitas"
            inputMode="numeric"
            placeholder="2"
            value={form.respostasGratuitas}
            onChange={(e) => patch({ respostasGratuitas: e.target.value })}
            disabled={readOnly}
          />
        </div>
      </Card>

      <Card className="flex flex-col gap-3 p-4" data-testid="preco-meta-do-mes">
        <div className="space-y-1">
          <h2 className="text-base font-medium">{t("Meta do mês por produto")}</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t(
              "Quantas vendas cada produto deve fazer no mês. Entre as ofertas que cabem no assunto da pessoa, a agente oferece primeiro a do produto mais atrás da meta; o assunto sempre vem antes da meta. O andamento aparece no Painel, no funil deste agente. Em branco, vale a ordem da lista.",
            )}
          </p>
        </div>
        <div className="flex max-w-xs flex-col gap-1">
          <Label htmlFor="preco-meta-do-mes">{t("Vendas por produto no mês")}</Label>
          <Input
            id="preco-meta-do-mes"
            inputMode="numeric"
            placeholder="150"
            value={form.metaDoMes}
            onChange={(e) => patch({ metaDoMes: e.target.value })}
            disabled={readOnly}
          />
        </div>
        <div className="flex max-w-md flex-col gap-1">
          <Label htmlFor="preco-metas-por-produto">{t("Meta própria de um produto (uma por linha)")}</Label>
          <Textarea
            id="preco-metas-por-produto"
            rows={3}
            placeholder={"Assinatura: 100"}
            value={form.metasPorProduto}
            onChange={(e) => patch({ metasPorProduto: e.target.value })}
            disabled={readOnly}
          />
        </div>
      </Card>

      <Card className="flex flex-col gap-3 p-4" data-testid="preco-internacional">
        <div className="space-y-1">
          <h2 className="text-base font-medium">{t("Quem escreve de fora do Brasil")}</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t(
              "Preço fixo, sem negociação, para número de outro país: quem está num país do euro paga em euro, e o resto do mundo em dólar. A agente diz esse valor e manda um link de cartão nessa moeda no lugar do link em reais. Precisa da Stripe conectada em Configurações › Pagamentos. Deixe em branco para não vender na moeda.",
            )}
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="preco-euro">{t("Valor em euro (€)")}</Label>
            <Input
              id="preco-euro"
              inputMode="decimal"
              placeholder="20,00"
              value={form.euro}
              onChange={(e) => patch({ euro: e.target.value })}
              disabled={readOnly}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="preco-dolar">{t("Valor em dólar (US$)")}</Label>
            <Input
              id="preco-dolar"
              inputMode="decimal"
              placeholder="25,00"
              value={form.dolar}
              onChange={(e) => patch({ dolar: e.target.value })}
              disabled={readOnly}
            />
          </div>
        </div>
      </Card>

      <Card className="flex flex-col gap-4 p-4" data-testid="pos-venda">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-medium">{t("Oferta para quem já comprou")}</h2>
            <p className="text-sm text-muted-foreground">
              {t(
                "Um segundo produto, por outro valor, oferecido uma vez a quem já pagou. Só vale depois da espera abaixo, e nunca para o produto que a pessoa acabou de comprar.",
              )}
            </p>
            {lerCatalogo(config) !== null ? (
              <p className="mt-2 rounded-md bg-warning-bg px-2 py-1 text-sm text-warning-fg" data-testid="pos-venda-cede-ao-catalogo">
                {t("O catálogo deste agente está ligado: a oferta de pós-venda abaixo não vale enquanto ele estiver ligado.")}
              </p>
            ) : null}
          </div>
          <Switch
            aria-label={t("Oferta para quem já comprou")}
            checked={form.posVenda.ligado}
            onCheckedChange={(ligado) => patch({ posVenda: { ...form.posVenda, ligado } })}
            disabled={readOnly}
          />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="pos-venda-preco">{t("Valor da segunda oferta (R$)")}</Label>
            <Input
              id="pos-venda-preco"
              inputMode="decimal"
              placeholder="70,00"
              value={form.posVenda.preco}
              onChange={(e) => patch({ posVenda: { ...form.posVenda, preco: e.target.value } })}
              disabled={readOnly}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="pos-venda-horas">{t("Esperar quantas horas depois do pagamento")}</Label>
            <Input
              id="pos-venda-horas"
              inputMode="numeric"
              value={form.posVenda.horas}
              onChange={(e) => patch({ posVenda: { ...form.posVenda, horas: e.target.value } })}
              disabled={readOnly}
            />
          </div>
          <div className="flex flex-col gap-1 md:col-span-2">
            <Label htmlFor="pos-venda-links">{t("Um link por produto (uma linha cada: Nome | https://…)")}</Label>
            <Textarea
              id="pos-venda-links"
              rows={4}
              placeholder={t("Nome do trabalho | https://…")}
              value={form.posVenda.links}
              onChange={(e) => patch({ posVenda: { ...form.posVenda, links: e.target.value } })}
              disabled={readOnly}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {t(
            "A agente oferece uma vez, sem prazo e sem pressão, e só manda o link se a pessoa quiser. O pagamento precisa chegar pelo aviso de compra do checkout para a oferta liberar.",
          )}
        </p>
      </Card>

      {!readOnly ? (
        <div className="flex justify-end">
          <Button type="button" onClick={() => void salvar()} disabled={salvando}>
            {salvando ? t("Salvando…") : t("Salvar preço")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
