/**
 * A INDICAÇÃO — a cliente indica uma amiga pelo link pessoal e ganha créditos na área quando a amiga paga a primeira
 * vez. Decisão do dono em 07/12/2026 (etapa 3 da comparação com a HighLevel): prêmio em créditos da área, e a amiga
 * chega marcada pelo link do WhatsApp, não pelo nome.
 *
 * O link abre o WhatsApp da empresa com "Oi! Vim pela indicação de Ana (código K7QX2M)". A frase faz a agente
 * reconhecer a indicação (`lib/preco/porta-de-entrada.ts`), e o código liga a amiga a quem indicou. Quem paga o prêmio
 * é o banco (`fn_indicacao_premiar`, migration 0975), na primeira cobrança registrada da amiga, por qualquer caminho de
 * pagamento; quem cria o código é `fn_indicacao_codigo`. A empresa nunca escreve para a amiga: quem manda o link é a
 * própria cliente.
 *
 * Pura.
 */

/** O formato do código que o banco gera: 6 caracteres sem 0/O/1/I. */
export const FORMA_DO_CODIGO_DE_INDICACAO = /^[A-HJ-NP-Z2-9]{6}$/;

/** Créditos de prêmio quando a configuração não diz. */
export const CREDITOS_DA_INDICACAO_PADRAO = 30;

/** A frase que a amiga manda, já pronta. O trecho "indicação … código X" é o que o banco procura. */
export function fraseDaIndicacao(nome: string | null, codigo: string): string {
  return nome ? `Oi! Vim pela indicação de ${nome} (código ${codigo})` : `Oi! Vim por indicação (código ${codigo})`;
}

/** O link pessoal: abre o WhatsApp da empresa com a frase. `null` sem WhatsApp configurado ou código inválido. */
export function linkDaIndicacao(whatsapp: string | null | undefined, nome: string | null, codigo: string): string | null {
  const numero = (whatsapp ?? "").replace(/\D/g, "");
  if (numero.length < 10 || !FORMA_DO_CODIGO_DE_INDICACAO.test(codigo)) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(fraseDaIndicacao(nome, codigo))}`;
}

/** O código dentro de uma fala ("… indicação … código k7qx2m") — o mesmo critério do gatilho do banco. */
export function codigoNaFala(corpo: string | null | undefined): string | null {
  const t = corpo ?? "";
  if (!/indica[çc][ãa]o/i.test(t)) return null;
  const m = t.match(/c[óo]digo\s+([A-Za-z0-9]{6})/i);
  return m ? m[1]!.toUpperCase() : null;
}

/** O link que a cliente compartilha: a rota escolhe o número vivo na hora do clique. */
export function caminhoDaIndicacao(slugDaOrganizacao: string, codigo: string): string {
  return `/c/${slugDaOrganizacao}/indica/${codigo}`;
}
