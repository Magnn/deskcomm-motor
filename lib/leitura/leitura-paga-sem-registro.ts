/**
 * LEITURA PAGA COM O COMPROVANTE EM DÚVIDA — a mesa espera o registro do pagamento.
 *
 * Medido em 26/12/2026 (José): pagou R$ 50 pela Leitura Completa (5 cartas) e o comprovante ficou em dúvida. A
 * agente pediu os 5 números e abriu a mesa assim mesmo. Sem pagamento registrado não há rodada paga, então o código
 * tratou os números como a leitura GRÁTIS de 3 cartas: ele recebeu 3 e ouviu que as cartas 4 e 5 "não existem".
 */
import { cobrancaNoTexto } from "@/lib/pagamentos/como-pagar-pix";
import { abreLeitura, slugDoExtra } from "@/lib/preco/extras";
import type { Extra } from "@/lib/preco/tipos";

import { LEITURA_SEM_CARTA, MARCA_CARTA, passoDaLeitura } from "./estado-da-leitura";

type Fala = { direction: "inbound" | "outbound"; body: string; sent_at: string };

/**
 * A leitura cobrada por último que espera o pagamento ser registrado, ou `null`. A leitura grátis que já estava no meio
 * quando a cobrança saiu continua: ela não depende deste pagamento. Pura.
 */
export function leituraPagaSemRegistro(
  mensagens: readonly Fala[],
  extras: readonly Extra[],
  comprovantePendente: boolean,
): Extra | null {
  if (!comprovantePendente) return null;
  for (let i = mensagens.length - 1; i >= 0; i -= 1) {
    const m = mensagens[i]!;
    const cobranca = m.direction === "outbound" ? cobrancaNoTexto(m.body ?? "") : null;
    if (!cobranca) continue;
    const slug = cobranca.nome === null ? null : slugDoExtra(cobranca.nome);
    const extra = extras.find((e) => slugDoExtra(e.name) === slug);
    if (!extra || !abreLeitura(extra)) return null;
    // Só o passo importa aqui, nunca quais cartas: a semente do sorteio não faz diferença.
    return passoDaLeitura("", mensagens.slice(0, i))?.passo === "revelar_carta" ? null : extra;
  }
  return null;
}

export function blocoDaLeituraPagaSemRegistro(extra: Extra): string {
  return [
    "",
    "",
    `LEITURA PAGA ESPERANDO O PAGAMENTO (${extra.name}, ${extra.reading_cards ?? 3} cartas)`,
    "O comprovante está com a equipe para conferir e o pagamento ainda NÃO foi registrado. Não revele carta, não interprete e não diga que a mesa está confirmada. " +
      `Se ela já mandou os números, diga que estão guardados; as ${extra.reading_cards ?? 3} cartas abrem assim que a equipe confirmar. Não prometa horário e não peça para pagar de novo.`,
  ].join("\n");
}

/** `null` = pode enviar. Texto = o que dizer ao modelo no lugar do envio. */
export function recusaDaCartaSemRegistro(corpo: string, presa: Extra | null): string | null {
  if (presa === null || !(MARCA_CARTA.test(corpo) || LEITURA_SEM_CARTA.test(corpo))) return null;
  return (
    `Envio recusado: a ${presa.name} foi paga, mas o comprovante ainda está em conferência. NÃO revele nem interprete carta agora. ` +
    "Diga que os números dela estão guardados e que a mesa abre assim que a equipe confirmar o pagamento."
  );
}
