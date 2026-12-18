---
impacto: capacidade_nova
secao: adicionado
titulo: "Sinais dele" na área do cliente — marcar num toque o que a outra pessoa fez e ver o termômetro dos sinais
---

Onde a carta do dia está ligada, a aba Hoje ganha o cartão "Sinais dele": 12 sinais (mandou mensagem, ligou, visualizou e
não respondeu, sumiu, bloqueou…) marcados num toque, um termômetro de 0 a 100 com a tendência (calculado por regra, sem IA,
só com o que ela marcou) e os últimos sinais. Os sinais são dela: só o servidor lê (`area_sinais`, migration 0990); a
equipe vê a contagem pelo evento `sinal_registrado`. O agente passa a ler os sinais dos últimos 14 dias no turno, para
mostrar que acompanha e saber se o momento esquentou ou esfriou, sem tratar o termômetro como previsão.
