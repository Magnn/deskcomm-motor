---
impacto: capacidade_nova
secao: adicionado
titulo: Prova da versão — compare duas versões de um agente nas mesmas conversas antes de publicar
---

O novo comando `scripts/prova-da-versao.ts` roda um arquivo de conversas de prova (cada uma com o que se espera da resposta: frases que devem ou não aparecer, quantos preços pode citar, ferramentas proibidas) contra duas versões do agente, no modo de teste do motor real — nada é enviado nem gravado no CRM. Mostra quantos casos cada versão aprova, quais a versão nova quebrou e quais consertou, e sai com erro quando a nova é pior: serve de trava antes de publicar. O arquivo de casos é da organização e fica fora do repositório.
