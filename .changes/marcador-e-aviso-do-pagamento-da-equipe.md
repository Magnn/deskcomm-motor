---
impacto: nada_mudou
secao: corrigido
titulo: Agente não manda marcador sem preencher e anuncia o pagamento registrado pela equipe
---

A mensagem do agente que traz um marcador de modelo sem preencher, como "[valor]" ou "[nome]", é
recusada antes de chegar ao cliente, e o agente reescreve com o dado real. Quando a equipe registra
um pagamento, a primeira mensagem do turno seguinte precisa dizer que o pagamento caiu: o agente
não pode mais se despedir nem dizer que a confirmação não apareceu.
