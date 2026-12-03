/**
 * A DIETA DE CONTEXTO DO TURNO. Decisão do dono, 02/12/2026: a agente deve ler o essencial, não tudo a cada vez.
 *
 * Medido em produção no mesmo dia (Cigana, deepseek-flash): cada resposta virava SEIS voltas do laço de ferramentas —
 * uma chamada de `send_message` por balão e uma volta final sem envio —, e cada volta relia ~50 mil tokens. Eram
 * ~300 mil tokens e 60–68 s por resposta. O divisor de bolhas (`split-message.ts`) já quebra UM corpo em até três
 * balões pelos parágrafos; a instrução antiga ("prefira várias mensagens curtas") e a descrição da ferramenta
 * ("envia UMA mensagem") é que levavam o modelo a chamar a ferramenta uma vez por balão.
 *
 * Primeiro passo: a resposta inteira numa chamada só, e o tamanho de cada parte do contexto registrado em todo turno,
 * para a etapa seguinte (o roteiro por etapa) cortar onde o peso está. Puro.
 */

/** O que o modelo lê quando o agente divide a resposta em balões. */
export const INSTRUCAO_DE_BALOES =
  'Responda como uma pessoa digitando no WhatsApp: frases curtas e naturais, uma ideia por balão. ' +
  'Escreva a resposta INTEIRA numa única chamada de send_message, com cada balão num parágrafo separado por uma ' +
  'linha em branco (até 3 balões); o sistema divide e envia no ritmo certo. Use as outras ferramentas ANTES de ' +
  'responder: depois do envio, outra mensagem neste turno é recusada (só as fotos de um produto, com produto_codigo, ' +
  'podem ir numa segunda chamada).';

/** A recusa da segunda resposta no mesmo turno (`inbound-turn.ts`, send_message). */
export const RECUSA_DA_SEGUNDA_RESPOSTA =
  'Envio recusado: você já respondeu nesta vez, e a resposta inteira vai numa chamada só. Não mande outra mensagem ' +
  'agora: espere ela responder. O que ia acrescentar fica para a próxima resposta. Encerre o turno.';

/**
 * Segunda chamada de send_message no turno: passam as fotos de um produto e a COBRANÇA. Medido em 02/12/2026: o cliente
 * pediu "Pix, manda a chave", a agente mandou "o seu trabalho é R$ 130" e a chave, numa segunda chamada, foi recusada;
 * no turno seguinte ela se perdeu nas recusas e o dono mandou a chave à mão para não perder a venda. Pura.
 * A ENTREGA paga também passa (03/12/2026): a Marlene pagou o Código da Conexão, perguntou "cadê?", a agente disse
 * "me dá um minutinho que eu mando o arquivo" e o relatório, na segunda chamada, foi recusado — ficou sem entrega.
 */
export function recusaSegundaResposta(jaRespondeu: boolean, produtoCodigo: string | undefined, cobrancaOuEntrega = false): boolean {
  return jaRespondeu && produtoCodigo === undefined && !cobrancaOuEntrega;
}

export interface PartesDoContexto {
  /** O prefixo estável: plataforma + roteiro + memória da organização + índice de skills. */
  residente: string;
  /** O roteiro do agente (já contido em `residente`). */
  roteiro: string;
  /** O system completo do turno: `residente` + os blocos situacionais do turno. */
  sistemaDoTurno: string;
  /** A abertura: histórico, notas, checkpoint e estado do contato. */
  contexto: string;
  /** Os sufixos por contato: skills casadas, dica do estágio, instrução de balões, roteiro da etapa. */
  sufixos: string;
  ferramentas: number;
}

/** O tamanho de cada parte, em caracteres (≈ 3,5 por token em português). Pura. */
export function medirContextoDoTurno(p: PartesDoContexto): Record<string, number> {
  const blocosDoTurno = Math.max(0, p.sistemaDoTurno.length - p.residente.length);
  const total = p.sistemaDoTurno.length + p.contexto.length + p.sufixos.length;
  return {
    total_chars: total,
    tokens_aprox: Math.round(total / 3.5),
    roteiro_chars: p.roteiro.length,
    residente_sem_roteiro_chars: Math.max(0, p.residente.length - p.roteiro.length),
    blocos_do_turno_chars: blocosDoTurno,
    contexto_chars: p.contexto.length,
    sufixos_chars: p.sufixos.length,
    ferramentas: p.ferramentas,
  };
}
