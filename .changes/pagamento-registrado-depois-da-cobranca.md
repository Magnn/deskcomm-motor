---
impacto: nada_mudou
secao: corrigido
titulo: Pagamento registrado depois de uma cobrança reenviada conta como pago
---

Quando a agente reenviava a chave do Pix depois de a cliente já ter pago, e o pagamento era registrado com a hora do Pix, as travas do envio achavam que nada tinha sido pago depois da última cobrança e seguravam a entrega ("a conferência continua"). Agora vale o mais tarde entre a hora do pagamento e a hora do registro.
