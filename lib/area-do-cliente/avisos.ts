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

/** O que aparece na tela de bloqueio. Convida, não cobra. */
export function avisoDoDia(p: { titulo: string; slug: string; temCartaDoDia: boolean }): AvisoDoDia {
  return {
    title: p.titulo,
    body: p.temCartaDoDia ? "A sua carta de hoje abriu ✦ Toque para ver o que ela diz." : "Tem novidade esperando por você na sua área ✦",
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
    body: p.entregaDoTrabalho ? "Chegou a próxima etapa do seu trabalho ✦ Toque para abrir." : `${quem} te respondeu ✦ Toque para ler.`,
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

export function configDosAvisos(bruto: Partial<ConfigDosAvisos> | undefined): ConfigDosAvisos {
  return { ativo: bruto?.ativo ?? false, hora: bruto?.hora ?? HORA_PADRAO_DO_AVISO };
}
