---
impacto: nada_mudou
secao: corrigido
titulo: Envio em canal oficial não segura conexão do banco durante as pausas
---
Nos canais sem risco de banimento (API oficial do WhatsApp, Messenger, Instagram), a mensagem do agente passou a sair depois de a verificação do envio terminar e soltar a conexão do banco. Antes, cada resposta segurava uma conexão pelo tempo inteiro do envio: as pausas entre as bolhas, a voz e as fotos. Isso chegava a 80 segundos, e em horário de pico a resposta de outras clientes ficava na fila atrás dessas pausas. Nos números via WAHA, que têm risco de banimento, nada muda: a fila por número continua espaçando as mensagens.
