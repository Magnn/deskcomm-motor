---
impacto: nada_mudou
secao: alterado
titulo: O agente escreve a resposta inteira numa chamada só — menos voltas do modelo, resposta mais rápida
---

Com as mensagens divididas ligadas, o agente passa a mandar a resposta inteira de uma vez, com cada balão num
parágrafo; o sistema divide e envia no ritmo de sempre (de 2 a 3 parágrafos viram um balão cada; mais que isso
continua juntado em até 3). Antes ele chamava a ferramenta de envio uma vez por balão, e cada chamada relia o
contexto inteiro: medido em produção, seis voltas e ~60 s por resposta. Cada turno também registra no log o
tamanho de cada parte do contexto, para o próximo passo da dieta cortar onde o peso está.
