---
impacto: nada_mudou
secao: corrigido
titulo: A cobrança sai mesmo quando o agente já respondeu no turno
---

A regra "uma resposta por turno" recusava a cobrança quando o agente a mandava numa segunda chamada, logo depois de
dizer o valor. O cliente que pediu a chave ficava sem ela. Agora a cobrança (chave, código ou link de pagamento) passa
sempre; só uma segunda mensagem sem cobrança continua recusada.
