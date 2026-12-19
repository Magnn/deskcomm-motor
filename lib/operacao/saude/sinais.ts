/**
 * A SAÚDE DA OPERAÇÃO — os poucos sinais que dizem que a venda parou por causa da máquina, não da conversa.
 *
 * Medido na ARCANUM entre outubro e dezembro de 2026: os piores dias não vieram da copy. Vieram de IA sem saldo
 * (17/12: ~13 h muda, R$ 27 no dia seguinte), chave Pix com alerta de golpe (13/12: R$ 13 no dia), números banidos
 * e webhook parado. Em cada caso alguém só percebeu horas depois, lendo conversa. A Central já tinha centenas de
 * avisos abertos, então mais um ali se perde: estes saem por e-mail e pelo WhatsApp da equipe, e são POUCOS de
 * propósito: alarme que toca em dia normal treina o dono a ignorar o alarme certo.
 *
 * Os limites saíram de um teste nos 12 dias anteriores (19/12/2026), a cada 15 minutos:
 *  - conversas sem resposta: o normal fica em 0–5; só a pane de 17/12 passou de 10 (alarme às 19:45, ~13 h antes
 *    de alguém ver);
 *  - número sem entrada por 1 h num horário que costuma ter ≥ 10/h: 5 ocorrências em 12 dias, todas reais;
 *  - chave recusada: na pane de 13/12 foram 2 clientes no dia; fora dela, 0 ou 1.
 *
 * Pura: a medição entra pronta (`./medir.ts`) e sai a lista do que está errado AGORA. Quem abre, repete e fecha o
 * aviso é `./rodada.ts`.
 */

/** Conversas esperando resposta há mais de 10 min (e menos de 3 h) a partir das quais a IA é dada como parada. */
export const LIMITE_SEM_RESPOSTA = 10;
/** Média de entrada por hora, neste horário, a partir da qual uma hora sem nada é anormal. */
export const MEDIA_MINIMA_PARA_MUDO = 10;
/** Clientes que não conseguiram pagar com a chave nas últimas 24 h. */
export const LIMITE_CHAVE_RECUSADA = 2;

/** O prefixo que identifica estes avisos na Central (e no placar, para somar as horas de pane). */
export const PREFIXO_DO_TITULO = "Operação:";

export interface NumeroMedido {
  final: string;
  status: string;
  entradaUltimaHora: number;
  /** Média de entrada na mesma hora dos 7 dias anteriores. */
  mediaDaHora: number;
  /** Recebeu alguma mensagem nos últimos 7 dias: número em uso, não sessão esquecida. */
  emUso: boolean;
}

export interface Medicao {
  conversasSemResposta: number;
  numeros: NumeroMedido[];
  clientesComChaveRecusada: number;
}

export interface Alerta {
  /** Estável entre rodadas: é por ele que a rodada sabe se o aviso aberto continua verdadeiro. */
  titulo: string;
  corpo: string;
}

export function avaliar(m: Medicao): Alerta[] {
  const alertas: Alerta[] = [];

  if (m.conversasSemResposta >= LIMITE_SEM_RESPOSTA) {
    alertas.push({
      titulo: `${PREFIXO_DO_TITULO} a IA parou de responder`,
      corpo:
        `${m.conversasSemResposta} conversas estão esperando resposta há mais de 10 minutos. ` +
        "As causas mais comuns: saldo do provedor de IA acabou (DeepSeek, OpenAI), o worker parou ou um deploy ficou no meio. " +
        "Confira o saldo dos provedores e Agente de IA › Execuções.",
    });
  }

  for (const n of m.numeros) {
    if (!n.emUso) continue;
    if (n.status !== "WORKING") {
      alertas.push({
        titulo: `${PREFIXO_DO_TITULO} número final ${n.final} fora do ar`,
        corpo:
          `O número final ${n.final} está com status ${n.status}. O rodízio já tira ele dos links do site. ` +
          "Confira no Gerenciador do WhatsApp da Meta se ele foi restrito ou banido.",
      });
    } else if (n.entradaUltimaHora === 0 && n.mediaDaHora >= MEDIA_MINIMA_PARA_MUDO) {
      alertas.push({
        titulo: `${PREFIXO_DO_TITULO} número final ${n.final} sem receber mensagens`,
        corpo:
          `O número final ${n.final} não recebeu nenhuma mensagem na última hora; neste horário ele recebe em média ` +
          `${Math.round(n.mediaDaHora)} por hora. Pode ser anúncio pausado ou reprovado, webhook parado ou número restrito.`,
      });
    }
  }

  if (m.clientesComChaveRecusada >= LIMITE_CHAVE_RECUSADA) {
    alertas.push({
      titulo: `${PREFIXO_DO_TITULO} clientes não conseguem pagar com a chave Pix`,
      corpo:
        `${m.clientesComChaveRecusada} clientes disseram nas últimas 24 h que o banco barrou a chave ou que não conseguem pagar com ela. ` +
        "Cada conversa já troca para a chave reserva sozinha; se continuar, troque a chave principal no agente (aba Preço).",
    });
  }

  return alertas;
}

/** O texto de quando o problema some: o dono precisa saber que pode parar de olhar. */
export function textoDaVolta(titulo: string, abertoEm: Date, agora: Date): string {
  const minutos = Math.max(1, Math.round((agora.getTime() - abertoEm.getTime()) / 60_000));
  const duracao = minutos < 120 ? `${minutos} min` : `${(minutos / 60).toFixed(1).replace(".", ",")} h`;
  return `Resolvido: ${titulo.slice(PREFIXO_DO_TITULO.length).trim()}. Voltou ao normal depois de ${duracao}.`;
}
