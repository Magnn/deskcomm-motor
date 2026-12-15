/**
 * O AVISO QUE A CONVERSA JÁ SUPEROU SAI DA CENTRAL SOZINHO.
 *
 * "Tarefa descartada" (`job_dead`) e "cliente sem resposta / pediu atendimento" (`handoff`) dizem a mesma coisa:
 * alguém ficou sem resposta. Quando a conversa recebe uma resposta DEPOIS do aviso (da IA ou de uma pessoa), o
 * aviso perdeu o objeto — mas seguia aberto. Medido em 15/12/2026 numa operação real: 1.091 avisos abertos, 577
 * deles já superados por uma resposta posterior, escondendo os poucos que pediam alguém de verdade.
 *
 * Fecha só o que foi superado; o resto continua aberto. Reabrir segue possível na Central. Pura.
 */
export const KINDS_SUPERAVEIS = ["job_dead", "handoff"] as const;

export interface AvisoAbertoDaConversa {
  id: string;
  contatoId: string | null;
  criadoEm: string;
}

/** Os avisos cujo contato recebeu resposta enviada DEPOIS da abertura do aviso. */
export function avisosSuperados(avisos: readonly AvisoAbertoDaConversa[], ultimaRespostaPorContato: ReadonlyMap<string, string>): string[] {
  return avisos
    .filter((a) => {
      const resposta = a.contatoId ? ultimaRespostaPorContato.get(a.contatoId) : undefined;
      return resposta !== undefined && Date.parse(resposta) > Date.parse(a.criadoEm);
    })
    .map((a) => a.id);
}
