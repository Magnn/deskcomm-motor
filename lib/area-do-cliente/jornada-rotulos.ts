/**
 * O nome e o sentido de cada estado da jornada no app, nas duas telas que o mostram: o painel da área do cliente
 * e o resumo da cliente no painel da conversa. Recebe o `t` de quem desenha, para a tradução seguir a tela.
 */
import type { EstadoNoApp } from "./jornada";

export function rotulosDoEstado(t: (s: string) => string): Record<EstadoNoApp, { nome: string; quer_dizer: string }> {
  return {
    compradora_recente: { nome: t("Comprou nesta semana"), quer_dizer: t("Pagou nos últimos 7 dias: nada de oferta, o trabalho em primeiro lugar.") },
    convidada_nao_entrou: { nome: t("Convidada, não entrou"), quer_dizer: t("Recebeu o link e nunca abriu o app.") },
    parada: { nome: t("Parada"), quer_dizer: t("Sem abrir o app há 7 dias ou mais.") },
    esfriando: { nome: t("Esfriando"), quer_dizer: t("De 3 a 6 dias sem abrir o app.") },
    entrou_nao_revelou: { nome: t("Entrou, não revelou a carta"), quer_dizer: t("Abriu o app e nunca virou a carta do dia.") },
    engajada_sem_compra: { nome: t("Engajada, nunca comprou"), quer_dizer: t("Revelou a carta em 3 dias ou mais e nunca pagou.") },
    revelou_sem_aviso: { nome: t("Revela a carta, sem aviso"), quer_dizer: t("Usa o app, mas não ligou o aviso no celular.") },
    sequencia_em_risco: { nome: t("Sequência em risco"), quer_dizer: t("Revelou ontem e ainda não hoje.") },
    ritual_pela_metade: { nome: t("Ritual pela metade"), quer_dizer: t("Revelou hoje e não escreveu no diário.") },
    em_dia: { nome: t("Em dia"), quer_dizer: t("Fez o que tinha para hoje.") },
  };
}
