---
impacto: capacidade_nova
secao: adicionado
titulo: Fluxo que começa num evento da Cakto
---

A caixa "Início" do fluxo ganha a origem **Cakto**: você escolhe o evento (compra aprovada, Pix ou boleto gerado, carrinho abandonado, compra recusada, reembolso, chargeback, assinatura cancelada ou renovada) e, se quiser, os produtos (pelo ID ou por parte do nome). Quando a Cakto avisa esse evento de uma pessoa que já está no CRM, ela entra no fluxo. O mesmo aviso reenviado não recomeça o fluxo, e o "Pix gerado" de um pedido que já foi pago não cobra quem pagou.

Na compra aprovada, o fluxo que escolheu o produto passa a entregar aquele produto. Sem produto escolhido, ele só entra quando não houver um fluxo "Entrega…" para a compra. Se o fluxo novo não conseguir começar, a entrega de sempre segue. Quem não tem nenhum fluxo com origem Cakto não vê diferença.

O diálogo "Novo fluxo" passa a usar os nomes de evento que a Cakto realmente manda. Antes eram nomes que nenhum aviso casaria, e a caixa avisava que a origem não disparava o fluxo.
