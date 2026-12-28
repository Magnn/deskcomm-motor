---
impacto: nada_mudou
secao: corrigido
titulo: Comprovante de Pix continua sendo lido quando o serviço de visão falha
---

Quando o serviço externo de leitura de imagens ficava sem crédito ou fora do ar, o comprovante de Pix em foto ou PDF podia ficar sem leitura, e o pagamento não era reconhecido.

Agora a leitura feita no próprio servidor vale nesses casos, desde que mostre o valor e a data com a hora do pagamento. Também foi corrigida a demora que fazia essa leitura desistir quando chegavam vários comprovantes ao mesmo tempo.
