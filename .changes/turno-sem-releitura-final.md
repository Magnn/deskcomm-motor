---
impacto: nada_mudou
secao: alterado
titulo: O agente para de reler a conversa depois de responder e anotar
---
Quando o agente já enviou a resposta e o passo seguinte só anotou (nota ou etapa), o turno termina ali, sem mais uma volta ao modelo que relia o contexto inteiro só para escrever um texto descartado. Medido em produção: 43% dos turnos, 18% dos tokens do turno e o tempo de uma chamada a menos. Se o agendamento de retorno estiver disponível e não tiver sido usado, o turno segue como antes.
