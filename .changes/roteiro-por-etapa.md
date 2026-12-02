---
impacto: capacidade_nova
secao: adicionado
titulo: Roteiro por etapa — o agente lê o capítulo da etapa da conversa e um resumo dos outros
---

O roteiro do agente pode marcar capítulos que só valem em algumas etapas da conversa, com
`[[ETAPA: antes_do_preco depois_do_preco | resumo de uma linha]] … [[/ETAPA]]` (etapas: `antes_do_preco`,
`depois_do_preco`, `cliente`). No atendimento, o capítulo da etapa entra inteiro e os outros só com o resumo:
o agente lê menos a cada resposta. A etapa vem da conversa (pagou = cliente; já ouviu um valor = depois do
preço). Retomadas e o painel de Teste continuam lendo o roteiro inteiro. Roteiro sem marcas não muda nada.
Cada turno também registra no log o tamanho de cada bloco montado para ele.
