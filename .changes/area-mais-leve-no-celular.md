---
impacto: nada_mudou
secao: alterado
titulo: A área do cliente abre mais rápido no celular e guarda as cartas do baralho
---

A primeira visita à área do cliente deixa de carregar cerca de 1,2 MB de JavaScript (cerca de 380 KB a menos pela rede, já comprimidos). A página de erro geral carregava, em toda página, o dicionário de traduções do painel, que a área não usa. Agora ele só é carregado quando um erro acontece.

As cartas do baralho (`catalog-photos/<organização>/leitura/cartas/NN.jpg`) chegam à tela pela rota `/c/<área>/carta/<número>`. A rota entrega a carta em WebP, cerca de um terço mais leve que o JPEG, num endereço que só muda quando o arquivo muda. O navegador passa a guardar a carta em vez de baixá-la de novo a cada visita, como acontecia com o link assinado do Storage. O arquivo original não muda e continua sendo o que a conversa do WhatsApp envia. A rota exige a sessão da área e tem limite de pedidos por IP.

A página da área também abre a conexão com o Storage logo no início e dá prioridade à foto da capa, o maior elemento da primeira tela. As fotos das abas que começam escondidas (cartas já tiradas, mesa de leituras, guias) só são baixadas quando a aba é aberta; antes, eram baixadas já na abertura da página, mesmo que a aba nunca fosse aberta.

Não há migration nem configuração nova.
