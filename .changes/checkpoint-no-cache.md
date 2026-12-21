---
impacto: nada_mudou
secao: corrigido
titulo: "O resumo de fim de turno volta a ser lido do cache do modelo na DeepSeek"
---

O resumo que o agente grava ao fim de cada turno repete o pedido do turno para o provedor ler tudo do cache. Ele ia com `tool_choice: none`, e a DeepSeek tira as ferramentas do prompt nesse caso: o cache parava no system e a conversa e os passos do turno eram pagos a preço cheio. Agora o pedido vai com as ferramentas como no turno, sem poder executar nenhuma. Se o modelo devolver uma chamada de ferramenta em vez do resumo, o pedido é refeito com `none`.
