---
impacto: nada_mudou
secao: corrigido
titulo: Falhas do provedor de IA que chegam depois de várias tentativas passam a ser classificadas certo
---

Depois de tentar de novo, a biblioteca de IA entrega o erro embrulhado e sem o código HTTP. Esse erro virava
"desconhecido", e por isso a chave reserva e o modelo leve não entravam: uma sobrecarga do modelo de visão deixou um
comprovante sem leitura. Agora o código da última tentativa vale, e "alta demanda" conta como provedor indisponível.
