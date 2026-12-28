/**
 * O LINK DA ÁREA DO CLIENTE DENTRO DA CONVERSA.
 *
 * ─── Por quê ─────────────────────────────────────────────────────────────────────────────────────
 * Medido em 17/10/2026: 50 pessoas tinham pago e nenhuma tinha recebido o link da área. A tela gera os
 * links em lote, mas só devolve uma lista para alguém mandar à mão — e o link é pessoal, então uma
 * campanha (o mesmo texto para todas) não serve.
 *
 * ─── Como ────────────────────────────────────────────────────────────────────────────────────────
 * Quem já comprou e ainda não recebeu o link pela conversa recebe o link no fim da PRIMEIRA resposta da
 * agente depois da compra: o código anexa `paragrafoDoLinkDaArea` (com a marca `[[AREA_DO_CLIENTE]]`), e só NA
 * HORA DO ENVIO `linkDaAreaNoLugarDaMarca` cria o convite (o mesmo da rota `POST /api/v1/area/convites`: token novo, o banco guarda só o hash) e troca
 * a marca pelo link. Link que não sai não é criado. O envio fica registrado como `convite_criado` com
 * `ref = 'conversa'`.
 *
 * ─── Insistir até ela usar o app (14/12/2026) ─────────────────────────────────────────────────────
 * Pedido do dono: depois do pagamento, a conversa vai para o chat do app (a área), porque a mensagem de
 * atendimento pelo WhatsApp oficial é PAGA depois da franquia de 1.000 por número por mês. Medido em dezembro:
 * 2.563 das 2.899 mensagens cobradas (89%) foram para quem já tinha pagado, e só 3 de 342 pagantes tinham usado
 * o chat da área. Era "uma vez por pessoa"; agora o convite volta a cada dia em que ela escreve pelo WhatsApp
 * (no máximo um a cada `HORAS_ENTRE_CONVITES`), até ela escrever pela área — aí para por `DIAS_DE_USO_DO_APP`.
 *
 * Falha alto: área desligada, quem não pagou ou convite que não grava recusa o envio com a instrução —
 * a marca crua nunca chega à pessoa.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { trazCobranca } from "@/lib/pagamentos/cobranca-anunciada";

import { lerConfigDaArea } from "./config";
import { ORIGEM_DA_AREA } from "./marcas";
import { registrarEvento } from "./eventos";
import { gerarToken, hashDoToken } from "./token";
import { VALIDADE_DO_CONVITE_DIAS, caminhoPublicoDaArea, origemDaArea } from "./vocabulario";

export const MARCA_DA_AREA = "[[AREA_DO_CLIENTE]]";
/** O `ref` do convite criado pela conversa — distingue do criado à mão na tela. */
export const REF_DA_CONVERSA = "conversa";

/** Entre dois convites pela conversa, no mínimo isto: um por dia, não um por resposta (cada balão é cobrado). */
export const HORAS_ENTRE_CONVITES = 20;
/** Quem escreveu pela área nestes dias já usa o app: o convite para. */
export const DIAS_DE_USO_DO_APP = 30;

/** O texto que o botão "Entrar pelo WhatsApp" da tela de entrada deixa pronto (`VistaDeEntrada`). */
export const PEDIDO_DO_LINK_DA_AREA = "Quero entrar na minha área do Meu Mistério";

// Os verbos e a "área" nos idiomas da área (pt, es, en, fr, it, de), nas duas ordens ("entrar na área", "Bereich einloggen").
const VERBO_DE_ENTRAR = String.raw`(?:entrar|entra|acessar|acceder|abrir|acesso|acceso|link|enlace|enter|access|sign\s*in|log\s*in|login|lien|acceder|entrer|entrare|accedere|einloggen|anmelden|zugang)`;
const AREA = String.raw`(?:area|espace|bereich)`;
const PEDE_A_AREA = new RegExp(String.raw`\b${VERBO_DE_ENTRAR}\b[^.!?\n]{0,30}\b${AREA}\b|\b${AREA}\b[^.!?\n]{0,30}\b${VERBO_DE_ENTRAR}\b`);

/**
 * "PERDI O APP" (20/12/2026). Medido: "perdi o app", "me envia o app", "qual nome do app", "não tenho mais o app" não
 * eram pedido de link — e a agente mandou baixar numa loja de aplicativos (a área é um site, não se baixa). Só com
 * artigo ou possessivo ("o app", "seu app", "pro app"): "meu aplicativo", "app do banco", "aplicativo de namoro" são
 * de outra coisa, quase sempre do Pix.
 */
const APP_DELA = String.raw`\b(?:o|seu|teu|do|no|pro|pelo|esse|ao)\s+(?:app|aplicativo)\b(?!\s+(?:do|da|de)\s+(?:banco|caixa|namoro|encontro|relacionamento|nubank|bradesco|itau|santander|inter|mercado|picpay|linkedin|linkdin))`;
const VERBO_DO_APP = String.raw`\b(?:perdi|sumiu|apaguei|desinstalei|nao tenho|nao acho|nao encontro|manda|mande|envia|envie|passa|qual|cade|preciso|link|entrar|entra|abrir|abre|acessar|baixar|instalar|voltar|quero|levar)\b`;
const PEDE_O_APP = new RegExp(String.raw`${VERBO_DO_APP}[^.!?\n]{0,30}${APP_DELA}`);

/**
 * ELA PEDIU O LINK DA ÁREA nas falas ainda sem resposta ("quero entrar na minha área", "manda o link da área"). 16/12/2026:
 * a tela de entrada passou a ter o WhatsApp como caminho principal (só 83 de 356 pagantes tinham e-mail), e quem pede
 * não pode esperar a janela de `HORAS_ENTRE_CONVITES`. Pura.
 */
export function pediuOLinkDaArea(mensagens: ReadonlyArray<{ direction: string; body: string | null }>): boolean {
  for (let i = mensagens.length - 1; i >= 0 && mensagens[i]!.direction === "inbound"; i -= 1) {
    const t = (mensagens[i]!.body ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    if (PEDE_A_AREA.test(t) || PEDE_O_APP.test(t)) return true;
  }
  return false;
}

export function temMarcaDaArea(texto: string): boolean {
  return texto.includes(MARCA_DA_AREA);
}

/**
 * JÁ COMPROU — o produto principal (`pago`) ou qualquer cobrança avulsa (`extra:<nome>`, ex. "Corte de Laços",
 * "Pergunta nova"). Até 30/10/2026 só `pago` contava: medido em 10 dias, 17 de 43 compradoras (todas de avulsos
 * pela Stripe) nunca podiam receber o link, embora a área mostre o que elas compraram. Pura.
 */
export function jaComprou(tags: readonly string[]): boolean {
  return tags.includes("pago") || tags.some((t) => t.startsWith("extra:"));
}

/**
 * O LINK SAI PELO CÓDIGO, não pelo juízo do modelo. Até 30/10/2026 a agente recebia a instrução de mandar o
 * link "numa resposta em que a conversa estiver tranquila" — e a conversa de quem compra quase nunca está:
 * medido em 10 dias, 1 de 26 compradoras elegíveis recebeu o link. Agora o parágrafo vai anexado ao fim da
 * primeira resposta depois da compra. Texto fixo, curto, sem oferta. Puro.
 */
/**
 * O APP PARA QUEM AINDA NÃO COMPROU (18/12/2026, pedido do dono). Medido: cobrada e sem pagar no mesmo dia, só 2,3% pagam
 * depois — mais uma oferta não muda isso; um motivo grátis de voltar (a carta do dia, os Sinais dele) muda o vínculo, e
 * quem entra na área recompra o dobro. O convite vai quando ela PEDE, quando ESFRIOU (cobrada há mais de
 * `HORAS_PARA_ESFRIAR` sem pagar) e na DESPEDIDA da conversa gratuita. Só onde a carta do dia está ligada: é ela (e os
 * sinais) que o convite promete.
 */
export const HORAS_PARA_ESFRIAR = 24;

/** Foi cobrada (chave, link ou código) há mais de `HORAS_PARA_ESFRIAR` horas? Quem chama já sabe que ela não comprou. Pura. */
export function esfriouSemPagar(mensagens: ReadonlyArray<{ direction: string; body?: string | null; sent_at?: string }>, agora: Date): boolean {
  const limite = agora.getTime() - HORAS_PARA_ESFRIAR * 3_600_000;
  return mensagens.some(
    (m) => m.direction === "outbound" && m.sent_at !== undefined && new Date(m.sent_at).getTime() < limite && trazCobranca(m.body ?? ""),
  );
}

/**
 * O CONVITE NO PICO (19/12/2026, pedido do dono: "levar o máximo para o app"). Em 7 dias, 1.372 pessoas falaram pelo
 * WhatsApp e 88 receberam o link (6%): o convite só ia na despedida ou depois de esfriar, quando a vontade já passou.
 * O pico é a síntese das 3 cartas — ela acabou de ouvir sobre ele e quer mais. Metade das pessoas (sorteio fixo pelo
 * contato) recebe ali o convite, com o que é dela de verdade no app: as cartas guardadas e os Sinais dele.
 * Medir pela receita por lead em 7 dias nos dois braços, não pelas entradas no app.
 */
export const TESTE_DO_CONVITE_NO_PICO = "convite-do-app-no-pico-2026-12-19";

/**
 * O NÚMERO VAI SAIR DO AR (22/12/2026, pedido do dono: "incentivar o uso do chat do app pra todos; esse número vai sair do
 * ar em breve"). Vai em todo convite: é o motivo para ela salvar o app agora, e não quando o número cair.
 */
export const AVISO_DO_NUMERO = "Este número vai sair do ar em breve, e pra gente não perder o contato a conversa continua no seu app.";

export function paragrafoDoLinkDaArea(semCompra = false, noPico = false): string {
  if (semCompra && noPico) {
    return `As três cartas que saíram pra você ficaram guardadas no seu app, e lá tem o termômetro dos sinais dele: você marca o que ele fizer e vê se está esquentando. ${AVISO_DO_NUMERO} Me chama por lá, que eu te respondo. É só tocar: ${MARCA_DA_AREA}`;
  }
  if (semCompra) {
    return `Enquanto isso, deixei um cantinho seu no app, de presente: a sua carta de hoje já está te esperando, e tem um lugar pra você marcar os sinais dele e ver se está esquentando. ${AVISO_DO_NUMERO} É só tocar: ${MARCA_DA_AREA}`;
  }
  // 18/12/2026: quem entra no app recompra o dobro (13,8% → 25,8%; 30,8% de quem faz algo lá), mas só 26 de 268 faziam
  // algo. O convite passa a dar uma tarefa: a carta do dia, a ação mais usada lá dentro.
  // 20/12/2026 (dono: atendimento das clientes no chat do app): o convite diz o que ela GANHA lá e pede o aviso — sem
  // ele, a resposta no app não chega a ela. (Até 22/12/2026 dizia: "nunca diz que o WhatsApp vai acabar" — ver `AVISO_DO_NUMERO`.)
  // 22/12/2026: de 89 que entraram pelo convite em 7 dias, 25 escreveram no app — o link caía no Hoje e a conversa
  // ficava numa aba. Agora ele abre DIRETO no chat (`paraConversa`) e o convite pede o primeiro "oi" por lá; o convite
  // do aviso aparece no próprio chat logo que ela escreve.
  return `Este número vai sair do ar em breve, então daqui pra frente o seu atendimento comigo fica no seu app: lá eu te respondo com calma, cada passo do seu trabalho fica guardado e a sua carta do dia te espera. Toca aqui, me manda um oi por lá e ativa o aviso que aparece, pra saber na hora que eu te respondi: ${MARCA_DA_AREA}`;
}

/**
 * A resposta pode levar o link no fim? Não quando ela cobra (código Pix, link de pagamento ou valor): o link da
 * área ao lado de uma cobrança confunde qual dos dois tocar. Também não quando a agente já escreveu a marca. Pura.
 */
export function respostaAceitaOLinkDaArea(corpo: string): boolean {
  if (temMarcaDaArea(corpo)) return false;
  return !/(^|\s)000201|buy\.stripe\.com|checkout|\bpix\b|R\$\s?\d/i.test(corpo);
}

/**
 * Esta pessoa deve receber o convite agora? Área ligada, já pagou, não escreveu pela área nos últimos
 * `DIAS_DE_USO_DO_APP` dias e não recebeu convite pela conversa nas últimas `HORAS_ENTRE_CONVITES` horas.
 * Nunca lança: na dúvida, o bloco não entra.
 */
export async function podeReceberOLinkDaArea(
  admin: SupabaseClient,
  args: {
    organizationId: string;
    contactId: string;
    tags: readonly string[];
    agora?: Date;
    /** Ela pediu o link agora (`pediuOLinkDaArea`): vai mesmo com convite recente ou com uso do app. */
    pediu?: boolean;
    /** O turno decidiu convidar quem ainda não comprou (esfriou ou despedida): ver `HORAS_PARA_ESFRIAR`. */
    semCompraLiberado?: boolean;
  },
): Promise<boolean> {
  const comprou = jaComprou(args.tags);
  if (!comprou && !args.pediu && !args.semCompraLiberado) return false;
  const agora = (args.agora ?? new Date()).getTime();
  const desde = (horas: number) => new Date(agora - horas * 3_600_000).toISOString();
  try {
    const [{ data: org }, { data: jaEnviado }, { data: usaOApp }] = await Promise.all([
      admin.from("organizations").select("settings").eq("id", args.organizationId).maybeSingle(),
      admin
        .from("area_eventos")
        .select("id")
        .eq("organization_id", args.organizationId)
        .eq("contact_id", args.contactId)
        .eq("tipo", "convite_criado")
        .eq("ref", REF_DA_CONVERSA)
        .gte("created_at", desde(HORAS_ENTRE_CONVITES))
        .limit(1),
      admin
        .from("messages")
        .select("id")
        .eq("organization_id", args.organizationId)
        .eq("contact_id", args.contactId)
        .eq("direction", "inbound")
        .eq("metadata->>origem", ORIGEM_DA_AREA)
        .gte("created_at", desde(DIAS_DE_USO_DO_APP * 24))
        .limit(1),
    ]);
    const config = lerConfigDaArea((org as { settings?: unknown } | null)?.settings);
    if (!config.ativo) return false;
    if (!comprou && !config.carta_do_dia) return false;
    if (args.pediu) return true;
    return (jaEnviado ?? []).length === 0 && (usaOApp ?? []).length === 0;
  } catch {
    return false;
  }
}

/** Troca a marca pelo link pessoal, criando o convite agora. `{ recusa }` = não envie. */
export async function linkDaAreaNoLugarDaMarca(args: {
  corpo: string;
  admin: SupabaseClient;
  organizationId: string;
  contactId: string;
  tags: readonly string[];
  /** A origem pública da instalação (`NEXT_PUBLIC_APP_URL`). */
  origem: string | undefined;
  /** O turno liberou o convite para quem ainda não comprou (`podeReceberOLinkDaArea` com `semCompraLiberado` ou `pediu`). */
  semCompraLiberado?: boolean;
  /** O link abre direto no chat (`?para=conversa`): o convite que diz "o seu atendimento comigo fica no seu app". */
  paraConversa?: boolean;
}): Promise<{ corpo: string } | { recusa: string }> {
  if (!temMarcaDaArea(args.corpo)) return { corpo: args.corpo };
  const recusa = (motivo: string) => ({
    recusa: `${motivo} Reescreva a mensagem SEM a marca ${MARCA_DA_AREA}.`,
  });
  const comprou = jaComprou(args.tags);
  if (!comprou && !args.semCompraLiberado) return recusa("O link da área é só de quem já comprou.");
  const origem = (args.origem ?? "").replace(/\/+$/, "");
  if (!/^https:\/\//.test(origem)) return recusa("A instalação não tem endereço público para o link.");

  const { data: org } = await args.admin.from("organizations").select("slug, settings").eq("id", args.organizationId).maybeSingle();
  const slug = (org as { slug?: string } | null)?.slug;
  if (!slug || !lerConfigDaArea((org as { settings?: unknown } | null)?.settings).ativo) {
    return recusa("A área do cliente está desligada nesta empresa.");
  }
  if (!comprou && !lerConfigDaArea((org as { settings?: unknown } | null)?.settings).carta_do_dia) {
    return recusa("O link da área é só de quem já comprou.");
  }

  const token = gerarToken();
  const { error } = await args.admin.from("area_convites").insert({
    organization_id: args.organizationId,
    contact_id: args.contactId,
    token_hash: hashDoToken(token),
    criado_por: null,
    expires_at: new Date(Date.now() + VALIDADE_DO_CONVITE_DIAS * 86_400_000).toISOString(),
  });
  if (error) return recusa("O link da área não pôde ser criado agora.");
  await registrarEvento(args.admin, {
    organizationId: args.organizationId,
    contactId: args.contactId,
    tipo: "convite_criado",
    ref: REF_DA_CONVERSA,
  });

  const config = lerConfigDaArea((org as { settings?: unknown } | null)?.settings);
  const link = `${origemDaArea(config.dominio, origem)}${caminhoPublicoDaArea(slug, config.apelido)}/entrar/${token}${args.paraConversa ? "?para=conversa" : ""}`;
  return { corpo: args.corpo.split(MARCA_DA_AREA).join(link) };
}
