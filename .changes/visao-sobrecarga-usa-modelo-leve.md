---
impacto: nada_mudou
secao: corrigido
titulo: Comprovante não fica sem leitura quando o modelo de visão está sobrecarregado
---

Quando o modelo de visão respondia "alta demanda", a leitura da imagem ou do PDF falhava e o comprovante ficava sem
conferência. Agora, nesse caso, a leitura tenta a chave reserva e o modelo leve da mesma família, como já fazia quando a
cota acabava.
