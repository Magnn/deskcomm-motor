---
impacto: nada_mudou
secao: alterado
titulo: A área do cliente abre mais rápido no celular e guarda as cartas do baralho
---

A primeira visita à área do cliente baixa cerca de 1,2 MB de JavaScript a menos. A página de erro geral carregava, em toda página, o dicionário de traduções do painel, que a área não usa. Agora ele só é carregado quando um erro acontece.

As cartas do baralho (`catalog-photos/<organização>/leitura/cartas/NN.jpg`) chegam à tela pela rota `/c/<área>/carta/<número>`. A rota entrega a carta em WebP, com cerca de um terço do peso do JPEG, num endereço que só muda quando o arquivo muda. O navegador passa a guardar a carta em vez de baixá-la de novo a cada visita, como acontecia com o link assinado do Storage. O arquivo original não muda e continua sendo o que a conversa do WhatsApp envia. A rota exige a sessão da área e tem limite de pedidos por IP.

A página da área também abre a conexão com o Storage logo no início, antes da primeira imagem.

Não há migration nem configuração nova.
