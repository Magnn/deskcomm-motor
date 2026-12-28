/**
 * OS AVISOS DA ÁREA DO CLIENTE — as regras puras (pedido do dono em 19/10/2026).
 *
 * A área vira um app no celular e quem quiser recebe UM aviso por dia, na hora que a empresa escolheu:
 * "a sua carta de hoje abriu". É o motivo diário de voltar, sem depender do WhatsApp.
 *
 * Contenção: um por dia, só para quem pediu, desligável na própria área, e sem culpa — o aviso convida,
 * nunca cobra ("você perdeu…" não existe aqui).
 */

/** A hora padrão do aviso, no relógio de parede da empresa. */
export const HORA_PADRAO_DO_AVISO = 8;

export interface ConfigDosAvisos {
  ativo: boolean;
  hora: number;
}

/**
 * O SILÊNCIO DA NOITE (22/12/2026, pedido do dono): das 22h às 8h, no relógio da empresa, nenhum aviso sai. A
 * resposta que chega nesse horário espera as 8h (`enviarAvisosDoDia`), e nunca vira mensagem no WhatsApp no lugar.
 */
export const SILENCIO_COMECA = 22;
export const SILENCIO_TERMINA = 8;
export const emSilencio = (hora: number): boolean => hora >= SILENCIO_COMECA || hora < SILENCIO_TERMINA;

/** Sem vir há tantos dias, o aviso diz que a carta esperou: nada zera, nada cobra. */
export const DIAS_PARA_A_CARTA_ESPERAR = 3;
/** A hora dela sai das visitas destes últimos dias. */
export const DIAS_DA_HORA_DELA = 30;

/**
 * A HORA DELA (22/12/2026): o aviso do dia sai na hora em que ela mais abre a área nos últimos `DIAS_DA_HORA_DELA` dias
 * (no relógio da empresa), puxada para dentro do horário permitido. Sem visita nenhuma, a hora da empresa. Empate:
 * a mais cedo. Puro.
 */
export function horaDela(horasDasVisitas: readonly number[], horaDaEmpresa: number): number {
  const vezes = new Map<number, number>();
  for (const h of horasDasVisitas) vezes.set(h, (vezes.get(h) ?? 0) + 1);
  let hora = horaDaEmpresa;
  let mais = 0;
  for (const [h, n] of vezes) {
    if (n > mais || (n === mais && h < hora)) {
      hora = h;
      mais = n;
    }
  }
  return Math.min(SILENCIO_COMECA - 1, Math.max(SILENCIO_TERMINA, hora));
}

/**
 * `horaDela` a partir das visitas (instantes ISO), contando só as dos últimos `DIAS_DA_HORA_DELA` dias. `horaLocal` lê a
 * hora no relógio da empresa (`partesNoFuso`); vem de fora porque este arquivo vai para o navegador sem o módulo de fuso.
 */
export function horaDelaPelasVisitas(visitas: readonly string[], horaLocal: (iso: string) => number, horaDaEmpresa: number, agora: Date): number {
  const desde = agora.getTime() - DIAS_DA_HORA_DELA * 86_400_000;
  return horaDela(visitas.filter((iso) => new Date(iso).getTime() >= desde).map(horaLocal), horaDaEmpresa);
}

/** O aviso sai na rodada da hora marcada, uma vez por dia por aparelho. */
export function deveAvisarAgora(p: { horaLocal: number; horaDoAviso: number; hojeLocal: string; ultimoAvisoDia: string | null }): boolean {
  return p.horaLocal === p.horaDoAviso && p.ultimoAvisoDia !== p.hojeLocal;
}

export interface AvisoDoDia {
  title: string;
  body: string;
  tag: string;
  href: string;
}

/**
 * O que aparece na tela de bloqueio. Convida, não cobra, e nunca fala de outra pessoa (a tela bloqueada é vista por
 * quem está perto). Textos aprovados pelo dono em 22/12/2026, palavra por palavra. `diasSemVir` = dias desde a última
 * visita (sem visita nenhuma, conta como muitos).
 */
export function avisoDoDia(p: { titulo: string; slug: string; temCartaDoDia: boolean; diasSemVir?: number }): AvisoDoDia {
  const esperou = (p.diasSemVir ?? 0) >= DIAS_PARA_A_CARTA_ESPERAR;
  return {
    title: p.titulo,
    body: !p.temCartaDoDia ? "Tem novidade esperando por você na sua área ✦" : esperou ? "Sua carta te esperou. Sem pressa." : "Sua carta de hoje está virada para baixo.",
    tag: "area-do-dia",
    href: `/c/${p.slug}?de=aviso`,
  };
}

/**
 * O AVISO DA RESPOSTA no celular (20/12/2026, pedido do dono: levar o atendimento das clientes para o chat do app).
 * Até aqui quem avisava "te respondi na sua área" era uma mensagem pelo WhatsApp — o app não andava sozinho. Com o
 * aviso ligado, a resposta chega como notificação do app. `tag` fixa: várias respostas seguidas viram UMA notificação
 * atualizada, nunca uma pilha. Puro.
 */
export function avisoDaRespostaNoApp(p: { titulo: string; slug: string; quem: string | null; entregaDoTrabalho?: boolean }): AvisoDoDia {
  const quem = p.quem?.trim() || "A gente";
  return {
    title: p.titulo,
    // "A Cigana te respondeu." — o texto aprovado em 22/12/2026, com o nome da guia de cada empresa.
    body: p.entregaDoTrabalho ? "Chegou a próxima etapa do seu trabalho ✦ Toque para abrir." : `${quem} te respondeu.`,
    tag: "area-conversa",
    href: `/c/${p.slug}?aba=conversa`,
  };
}

/**
 * O convite para o aviso vem DEPOIS do valor, nunca na primeira tela: a partir do segundo dia de visita,
 * ou depois de a pessoa já ter revelado a carta do dia ou terminado uma leitura. (Na mesma visita, a tela
 * também convida logo depois de ela revelar — `EVENTO_DE_VALOR`.) Quem já CONVERSA pelo app é convidada
 * na hora: sem o aviso, ela não fica sabendo da resposta (20/12/2026). Quem já comprou também: é ela que passa a ser
 * atendida pelo app.
 */
export function convidarParaOAviso(p: { diasDeVisita: number; jaViuValor: boolean; conversaPeloApp?: boolean; comprou?: boolean }): boolean {
  return p.diasDeVisita >= 2 || p.jaViuValor || p.conversaPeloApp === true || p.comprou === true;
}

/** O evento da janela que a área dispara quando a pessoa acaba de ver valor (revelou a carta, leu a mesa). */
export const EVENTO_DE_VALOR = "area-viu-valor";

/**
 * O evento que leva uma pergunta à Mesa de leituras de fora dela (o "Pergunte às cartas" do Hoje, o convite depois
 * da carta do dia): a gaveta da Mesa abre e a pergunta já vem escrita.
 */
export const EVENTO_PERGUNTAR = "area-perguntar";

/** A jornada da primeira semana pede o aviso: o convite volta mesmo se ela tinha tocado em "Agora não". */
export const EVENTO_PEDIR_AVISO = "area-pedir-aviso";

/**
 * O "AGORA NÃO" DO PEDIDO NA CONVERSA (22/12/2026): adia para outro dia, não esconde para sempre. Depois de
 * `VEZES_DO_AGORA_NAO` recusas, o pedido não volta: convidar todo dia quem já disse não três vezes seria cobrar.
 */
export const VEZES_DO_AGORA_NAO = 3;
export interface AdiamentoDoPedido {
  dia: string;
  vezes: number;
}
/** Lê o que o aparelho guardou. O "1" de antes (escondido para sempre) vira uma recusa num dia que já passou. Puro. */
export function lerAdiamento(guardado: string | null): AdiamentoDoPedido | null {
  if (guardado === "1") return { dia: "", vezes: 1 };
  try {
    const a = JSON.parse(guardado ?? "null") as Partial<AdiamentoDoPedido> | null;
    return typeof a?.dia === "string" && Number.isInteger(a.vezes) ? { dia: a.dia, vezes: a.vezes as number } : null;
  } catch {
    return null;
  }
}
export const pedidoAdiado = (a: AdiamentoDoPedido | null, hoje: string): boolean => a !== null && (a.dia === hoje || a.vezes >= VEZES_DO_AGORA_NAO);
export const adiarPedido = (a: AdiamentoDoPedido | null, hoje: string): AdiamentoDoPedido => ({ dia: hoje, vezes: (a?.vezes ?? 0) + 1 });

export function configDosAvisos(bruto: Partial<ConfigDosAvisos> | undefined): ConfigDosAvisos {
  return { ativo: bruto?.ativo ?? false, hora: bruto?.hora ?? HORA_PADRAO_DO_AVISO };
}
