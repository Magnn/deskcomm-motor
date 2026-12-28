---
impacto: nada_mudou
secao: corrigido
titulo: Área do cliente confere o tipo real do arquivo enviado pelo chat
---

Foto e áudio mandados pela conversa da área do cliente agora são conferidos pelos primeiros bytes, não só pelo tipo que o navegador declara: um arquivo com nome de foto que não é foto (um executável, um PDF) é recusado, e o que passa é gravado com o tipo verdadeiro — o mesmo que a transcrição e a leitura de imagem recebem.
