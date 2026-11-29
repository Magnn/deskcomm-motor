---
impacto: nada_mudou
secao: corrigido
titulo: O Pix sai no valor combinado mesmo quando o desconto foi dito na mensagem anterior
---

Quando a agente oferecia um valor menor numa mensagem e a cliente aceitava na seguinte ("passa seu pix"), a cobrança podia sair no valor cheio: a mensagem do pagamento não repetia o valor, e o sistema só olhava a mensagem do momento. A cliente via R$ 130 depois de ouvir R$ 100.

Agora, sem valor na mensagem do pagamento, vale o último valor da escada que a agente disse na conversa.
