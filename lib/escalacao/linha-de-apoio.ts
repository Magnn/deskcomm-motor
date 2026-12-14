/**
 * O 188 UMA VEZ, NÃO EM TODA MENSAGEM. Medido em 14/12/2026: a Marines, triste pela filha e pelo filho que perdeu, sem
 * falar em se machucar, ouviu o 188 sete vezes em 12 minutos — e o pedido dela ("me ajuda a trazer o amor dela de
 * volta") ficou sem resposta. Repetir o número não cuida de ninguém: soa como máquina e afasta.
 *
 * Sem risco de vida recente (`ehRiscoDeVida`, 72 h), a frase com o 188/CVV/180 sai de novo só depois de
 * `HORAS_ENTRE_LINHAS_DE_APOIO`. Com risco de vida, nada muda: o número vai sempre que a agente escrever. Pura.
 */
const LINHA_DE_APOIO = /\b(?:188|180|cvv)\b/i;
export const HORAS_ENTRE_LINHAS_DE_APOIO = 6;

export function semLinhaDeApoioRepetida(
  corpo: string,
  enviadasRecentes: readonly string[],
  riscoDeVidaRecente: boolean,
): { corpo: string; retiradas: number } {
  if (riscoDeVidaRecente || !LINHA_DE_APOIO.test(corpo)) return { corpo, retiradas: 0 };
  if (!enviadasRecentes.some((t) => LINHA_DE_APOIO.test(t))) return { corpo, retiradas: 0 };
  let retiradas = 0;
  const paragrafos = corpo
    .split(/\n{2,}/)
    .map((p) => {
      const frases = p.match(/[^.!?]+[.!?]*\s*/g) ?? [p];
      const ficam = frases.filter((f) => {
        if (!LINHA_DE_APOIO.test(f)) return true;
        retiradas += 1;
        return false;
      });
      return ficam.join("").trim();
    })
    .filter((p) => p !== "");
  return { corpo: paragrafos.join("\n\n"), retiradas };
}
