---
impacto: nada_mudou
secao: corrigido
titulo: O boleto emitido pelo agente registra o produto que foi oferecido, não outro de mesmo preço
---

Quando dois produtos tinham o mesmo valor, o boleto emitido na conversa gravava o primeiro produto avulso daquele preço, mesmo que o agente tivesse oferecido outro. Os produtos do catálogo nem entravam na escolha. O pagamento confirmado entrava na receita com o nome errado, e o agente seguia a conversa como se a pessoa tivesse comprado outra coisa.

Agora, entre os produtos daquele valor, vale o que a mensagem do boleto nomeia; se ela não nomear nenhum, vale o que a mensagem mais recente do agente nomeou. Quando nenhuma mensagem nomeia um produto, o comportamento continua o de antes.
