---
impacto: nada_mudou
secao: corrigido
titulo: Comprovante mal lido não trava a conferência, e o mesmo Pix reenviado não vira venda em dobro
---

Quando a leitura da imagem estragava o ID da transação do Pix (um zero a menos, por
exemplo), o comprovante ficava em dúvida mesmo com o valor e a hora certos. Agora ele
vale pela hora impressa, como o comprovante de banco que não imprime o ID, desde que o
valor seja o de uma cobrança feita na conversa.

Uma imagem nova que ainda não foi lida também deixa de esconder o comprovante que
chegou antes dela. E, se a pessoa mandar o mesmo Pix em outro print, o pagamento é
confirmado sem ser registrado de novo no faturamento.
