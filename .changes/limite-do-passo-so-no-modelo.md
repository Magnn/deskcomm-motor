---
impacto: nada_mudou
secao: corrigido
titulo: Agente com ritmo "Como gente" não tem mais o turno cortado aos 90 s no meio das mensagens
---

O limite de 90 s, feito para cortar um provedor de IA travado, contava também as pausas de propósito
entre os balões do ritmo "Como gente". Respostas com três balões longos passavam dos 90 s e eram
interrompidas, quase sempre no balão da oferta, e o resto do turno (anotação, próximos envios) era
refeito ou se perdia. Agora os 90 s valem só para a espera pelo provedor. A chave reserva continua
assumindo quando ele trava, e o turno inteiro tem um teto de 5 minutos.
