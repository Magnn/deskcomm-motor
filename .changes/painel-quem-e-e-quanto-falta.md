---
impacto: capacidade_nova
secao: adicionado
titulo: O painel da conversa mostra de onde a pessoa veio, a idade, quanto falta pagar, se usa o app e o custo de IA
---

O cartão do contato ganhou a idade, quando a data de nascimento é conhecida, e um bloco "De onde veio". Ele mostra o caminho de entrada (anúncio para o WhatsApp, anúncio pelo site, quiz, WhatsApp direto) e a rede (Instagram ou Facebook). Mostra também a posição (feed, story, reels), quando a plataforma informou. Completam o bloco o formato e o nome do anúncio e da campanha. No clique direto para o WhatsApp a Meta não informa a posição por pessoa. Para os leads do site, a posição chega pelo parâmetro `utm_placement={{placement}}` no link do anúncio.

O resumo da cliente passou a mostrar no topo o valor que falta pagar e o dia combinado, quando há restante. Abaixo aparecem a última vez que ela entrou no app (ou "Nunca entrou") e quanto a IA já gastou com ela, em dólar, que é a moeda cobrada pelo fornecedor.

Um índice novo em `llm_calls` (migration 0981) mantém o custo por contato rápido. Em banco grande, o índice pode ser criado antes com `create index concurrently`.
