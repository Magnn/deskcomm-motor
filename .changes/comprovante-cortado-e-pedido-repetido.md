---
impacto: nada_mudou
secao: corrigido
titulo: Comprovante Pix com o ID cortado confere, e o agente não repete o pedido em seguida
---

Quando a leitura da imagem cortava o ID da transação do Pix, o comprovante ficava
em dúvida e a venda não entrava no faturamento. Agora o pedaço lido (banco, data e
hora) basta, desde que o valor seja o de uma cobrança feita na conversa; o mesmo
comprovante mandado de novo continua recusado.

O agente também deixa de pedir o comprovante várias vezes seguidas: um pedido a cada
30 minutos, até chegar a imagem. E o pedido dos números da leitura sai uma vez por
resposta.
