/**
 * O RELATÓRIO EM PDF NÃO SE ADIANTA NO CHAT (18/12/2026, pedido do dono).
 *
 * Visto em 18/12: o Paulinho mandou o comprovante da Sinastria Amorosa (R$ 67), a conferência ainda não tinha registrado,
 * e a agente começou a entregar o "Código da Conexão" em texto — "*1) Por que ela mexe tanto com você* Você é de
 * Capricórnio…" (ele é de Aquário). A entrega desses produtos é o PDF gerado depois do pagamento registrado
 * (`relatorio-pronto.ts`); adiantar no chat entrega de graça, sai sem o cuidado do relatório e erra.
 *
 * A régua: um extra com `report` foi cobrado na conversa (últimas 72 h) e ainda não está pago → o turno avisa a agente,
 * e o envio recusa o balão que entrega o conteúdo (partes numeradas; na sinastria, a leitura de dois signos). Puro.
 */
import { cobrancaNoTexto } from "@/lib/pagamentos/como-pagar-pix";

import { slugDoExtra, type ExtraPago } from "./extras";
import type { Extra } from "./tipos";

const JANELA_MS = 72 * 3_600_000;

type ExtraComRelatorio = Extra & { report: NonNullable<Extra["report"]> };

/** Os extras de relatório cobrados nas falas recentes que ainda não aparecem como pagos. */
export function relatoriosAguardandoPagamento(
  extras: readonly Extra[],
  mensagens: ReadonlyArray<{ direction: string; body?: string | null; sent_at?: string }>,
  pagos: readonly ExtraPago[],
  agora: Date,
): ExtraComRelatorio[] {
  const comRelatorio = extras.filter((e): e is ExtraComRelatorio => e.report !== undefined);
  if (comRelatorio.length === 0) return [];
  const pagosSlugs = new Set(pagos.map((p) => p.slug));
  const cobrados = new Set<string>();
  for (const m of mensagens) {
    if (m.direction !== "outbound") continue;
    const t = m.sent_at ? Date.parse(m.sent_at) : Number.NaN;
    if (!Number.isNaN(t) && agora.getTime() - t > JANELA_MS) continue;
    const c = cobrancaNoTexto(m.body ?? "");
    if (!c) continue;
    const porNome = c.nome ? comRelatorio.find((e) => slugDoExtra(e.name) === slugDoExtra(c.nome!)) : undefined;
    const mesmoValor = comRelatorio.filter((e) => e.price_cents === c.valorCents);
    const extra = porNome ?? (mesmoValor.length === 1 ? mesmoValor[0] : undefined);
    if (extra) cobrados.add(slugDoExtra(extra.name));
  }
  return comRelatorio.filter((e) => cobrados.has(slugDoExtra(e.name)) && !pagosSlugs.has(slugDoExtra(e.name)));
}

const SIGNOS = ["aries", "touro", "gemeos", "cancer", "leao", "virgem", "libra", "escorpiao", "sagitario", "capricornio", "aquario", "peixes"];
const semAcento = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** "*1) Por que ela mexe…", "2) …" no começo de uma linha: a estrutura de parte do relatório. */
const PARTE_NUMERADA = /(^|\n)\s*\*?\s*[1-9]\)\s*\S/;

/** O balão entrega o conteúdo do relatório que ainda não foi pago? Devolve a instrução de recusa, ou `null`. */
export function adiantaRelatorio(corpo: string, pendentes: readonly ExtraComRelatorio[]): string | null {
  if (pendentes.length === 0) return null;
  const texto = semAcento(corpo);
  const signos = new Set(SIGNOS.filter((s) => new RegExp(`\\b${s}\\b`).test(texto)));
  const sinastria = pendentes.some((e) => e.report.kind === "sinastria") && signos.size >= 2;
  if (!sinastria && !PARTE_NUMERADA.test(corpo)) return null;
  const nomes = pendentes.map((e) => e.report.title ?? e.name).join(", ");
  return (
    `Envio recusado: ${nomes} é entregue em PDF, gerado assim que o pagamento for registrado — não adiante o conteúdo no chat. ` +
    "Se ela mandou o comprovante, diga que recebeu e que o relatório sai assim que a conferência fechar; se ainda não pagou, " +
    "fale do que o relatório vai mostrar para ela, sem ler os signos nem escrever as partes."
  );
}

/** O aviso do turno enquanto o relatório espera o pagamento. Vazio sem pendente. */
export function blocoDoRelatorioAguardando(pendentes: readonly ExtraComRelatorio[]): string {
  if (pendentes.length === 0) return "";
  const nomes = pendentes.map((e) => e.report.title ?? e.name).join(", ");
  return [
    "",
    "",
    "RELATÓRIO EM PDF AGUARDANDO O PAGAMENTO",
    `- ${nomes} foi cobrado e ainda não está registrado como pago. A entrega é o PDF, que sai sozinho depois do registro.`,
    "- NÃO adiante o conteúdo no chat (nem os signos, nem as partes). Pode pedir os dados que o relatório precisa e dizer que ele sai assim que o pagamento for confirmado.",
  ].join("\n");
}
