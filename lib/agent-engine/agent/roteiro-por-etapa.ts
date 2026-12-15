/**
 * O ROTEIRO POR ETAPA (dieta de contexto, passo 2). Decisão do dono, 02/12/2026: a agente lê o essencial da etapa em
 * que a conversa está e um resumo de uma linha das outras, em vez do roteiro inteiro a cada resposta. Método das
 * camadas de contexto (resumo, visão geral, detalhe) de sistemas como o OpenViking, feito aqui dentro.
 *
 * O roteiro marca os capítulos que só valem em algumas etapas:
 *
 *     [[ETAPA: antes_do_preco depois_do_preco | Negociação: como responder a "não cabe" e às datas.]]
 *     …o capítulo…
 *     [[/ETAPA]]
 *
 * Na etapa listada, o capítulo entra inteiro (sem as marcas); fora dela, só a linha de resumo. Texto fora das marcas
 * vale sempre. Roteiro sem marcas sai idêntico — quem não usa o recurso não muda nada. Puro.
 */

export const ETAPAS_DO_ROTEIRO = ['antes_do_preco', 'depois_do_preco', 'cliente'] as const;
export type EtapaDoRoteiro = (typeof ETAPAS_DO_ROTEIRO)[number];

const ABRE = /^[ \t]*\[\[ETAPA:([^|\]]*)\|([^\]]*)\]\][ \t]*$/;
const FECHA = /^[ \t]*\[\[\/ETAPA\]\][ \t]*$/;

/**
 * O roteiro desta etapa. `null` = o roteiro inteiro, só sem as marcas (para quem não sabe a etapa: retomada, painel
 * de teste, runtime antigo). Marca malformada ou sem fechamento: o roteiro inteiro sem as marcas — errar para o lado
 * de ler demais é seguro; para o de ler de menos, não.
 */
export function roteiroDaEtapa(roteiro: string, etapa: EtapaDoRoteiro | null): string {
  if (!roteiro.includes('[[ETAPA:')) return roteiro;
  const linhas = roteiro.split('\n');
  const saida: string[] = [];
  let dentro: { etapas: string[]; resumo: string; corpo: string[] } | null = null;
  for (const linha of linhas) {
    const abre = ABRE.exec(linha);
    if (abre) {
      if (dentro !== null) return semMarcas(roteiro);
      dentro = { etapas: abre[1]!.trim().split(/[\s,]+/).filter(Boolean), resumo: abre[2]!.trim(), corpo: [] };
      continue;
    }
    if (FECHA.test(linha)) {
      if (dentro === null) return semMarcas(roteiro);
      if (etapa === null || dentro.etapas.includes(etapa)) saida.push(...dentro.corpo);
      else if (dentro.resumo !== '') saida.push(`(${dentro.resumo} Não se aplica nesta etapa da conversa.)`);
      dentro = null;
      continue;
    }
    (dentro?.corpo ?? saida).push(linha);
  }
  return dentro === null ? saida.join('\n') : semMarcas(roteiro);
}

/** O roteiro inteiro, só sem as linhas de marca. */
export function semMarcas(roteiro: string): string {
  if (!roteiro.includes('[[ETAPA:') && !roteiro.includes('[[/ETAPA]]')) return roteiro;
  return roteiro
    .split('\n')
    .filter((l) => !ABRE.test(l) && !FECHA.test(l))
    .join('\n');
}

const PRECO_DITO = /R\$\s?\d/;

/**
 * Em que etapa a conversa está: quem já pagou é cliente; senão, se um valor já foi dito por nós. Pura.
 *
 * `precoDitoNoBanco` existe porque `mensagens` é só a janela do turno (80 mensagens / 8 mil tokens). Medido em
 * 15/12/2026: em 36% dos turnos depois do preço, o último valor dito estava a mais de 40 mensagens — fora da janela,
 * a conversa caía em `antes_do_preco` no meio da negociação. Quem chama lê o histórico inteiro e passa o fato.
 */
export function etapaDaConversa(p: {
  comprou: boolean;
  mensagens: readonly { direction: string; body: string | null }[];
  precoDitoNoBanco?: boolean;
}): EtapaDoRoteiro {
  if (p.comprou) return 'cliente';
  return p.precoDitoNoBanco === true || p.mensagens.some((m) => m.direction === 'outbound' && PRECO_DITO.test(m.body ?? ''))
    ? 'depois_do_preco'
    : 'antes_do_preco';
}

/** A mesma régua de `PRECO_DITO`, em SQL (POSIX), para ler o histórico inteiro. */
export const PRECO_DITO_SQL = 'R\\$[[:space:]]?[0-9]';
