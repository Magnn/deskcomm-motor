/**
 * O RESUMO DA CLIENTE no painel da conversa (pedido do dono em 07/12/2026): quanto ela já deixou, como entrou, em que
 * dias compra. Lê as linhas do livro de receita (`revenue_ledger`) dela. Pura: o fuso vem de quem chama.
 *
 * Faturamento = cobranças menos devoluções e estornos (o ajuste entra com o sinal que tem). "Entrada" = a primeira
 * compra: o produto pelo qual ela entrou e quanto pagou.
 */
export interface LinhaDaReceita {
  event_type: string;
  amount_cents: number;
  occurred_at: string;
  produto: string | null;
}

export interface Compra {
  produto: string | null;
  valor_cents: number;
  em: string;
}

export interface ResumoDasCompras {
  faturamento_cents: number;
  compras: number;
  entrada: Compra | null;
  ultima: Compra | null;
  dias_desde_a_ultima: number | null;
  /** Dias da semana em que ela comprou, do mais frequente ao menos (0 = domingo), com quantas compras. */
  dias_da_semana: { dia: number; compras: number }[];
  /** Média de dias entre uma compra e a seguinte; `null` com menos de duas. */
  intervalo_medio_dias: number | null;
  /** As mais recentes primeiro, até 8. */
  recentes: Compra[];
}

const DIA_MS = 86_400_000;

function diaDaSemana(iso: string, timeZone: string): number {
  const nome = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone }).format(new Date(iso));
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(nome);
}

export function resumoDasCompras(linhas: readonly LinhaDaReceita[], agora: Date, timeZone = "America/Sao_Paulo"): ResumoDasCompras {
  let faturamento = 0;
  const compras: Compra[] = [];
  for (const l of linhas) {
    if (l.event_type === "charge" && l.amount_cents > 0) {
      faturamento += l.amount_cents;
      compras.push({ produto: l.produto?.trim() || null, valor_cents: l.amount_cents, em: l.occurred_at });
    } else if (l.event_type === "refund" || l.event_type === "chargeback") {
      faturamento -= Math.abs(l.amount_cents);
    } else if (l.event_type === "adjustment") {
      faturamento += l.amount_cents;
    }
  }
  compras.sort((a, b) => Date.parse(a.em) - Date.parse(b.em));
  const porDia = new Map<number, number>();
  for (const c of compras) {
    const d = diaDaSemana(c.em, timeZone);
    porDia.set(d, (porDia.get(d) ?? 0) + 1);
  }
  const ultima = compras.at(-1) ?? null;
  return {
    faturamento_cents: faturamento,
    compras: compras.length,
    entrada: compras[0] ?? null,
    ultima,
    dias_desde_a_ultima: ultima ? Math.max(0, Math.floor((agora.getTime() - Date.parse(ultima.em)) / DIA_MS)) : null,
    dias_da_semana: [...porDia].map(([dia, n]) => ({ dia, compras: n })).sort((a, b) => b.compras - a.compras || a.dia - b.dia),
    intervalo_medio_dias:
      compras.length < 2
        ? null
        : Math.round((Date.parse(compras.at(-1)!.em) - Date.parse(compras[0]!.em)) / DIA_MS / (compras.length - 1)),
    recentes: compras.slice(-8).reverse(),
  };
}
