/**
 * O FECHAMENTO PELA VITRINE — o checkpoint pedido com as tools só de vitrine (`toolChoice: 'vitrine'`).
 *
 * O pedido do fechamento repete o do último passo do turno para o provedor ler tudo do cache. Com
 * `tool_choice: none` a DeepSeek tira as tools do prompt, e o fechamento perdia o cache de tudo depois do
 * system (medido em 21/12/2026). Com o automático o cache bate, mas o modelo pode devolver uma chamada de
 * tool em vez do texto do checkpoint — nada executa (o seam tira o `execute`). Esta regra diz quando isso
 * aconteceu, para o fechamento ser pedido de novo com `none`. Pura.
 */
export function fechamentoChamouFerramenta(resultado: { text?: string | null; toolCalls?: ReadonlyArray<unknown> | null }): boolean {
  return (resultado.text ?? '').trim() === '' && (resultado.toolCalls?.length ?? 0) > 0;
}
