---
impacto: nada_mudou
secao: corrigido
titulo: Teste A/B do roteiro — o contato da versão em teste volta a receber resposta
---

Quando o aprendizado automático testava uma versão nova do roteiro, os contatos sorteados para ela não
recebiam resposta: a trava que impede o agente de responder com uma versão trocada tratava a versão em
teste como trocada. A trava agora confere a versão publicada, e a versão em teste responde normalmente.
