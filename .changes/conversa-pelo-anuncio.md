---
impacto: capacidade_nova
secao: adicionado
titulo: Anúncio direto para o chat do app, sem login nem WhatsApp
---

O anúncio pode levar a pessoa direto ao chat da área do cliente, no endereço `/c/<sua-org>/conversa`. Ela vê a
conversa com a guia pronta para escrever. Não precisa de login, de código nem de WhatsApp.

- **A ficha nasce na primeira mensagem**, junto com a sessão do app e a conversa. Abrir a página não cria nada, nem
  quando o robô do anúncio abre o link.
- **O clique do anúncio fica guardado** (`fbclid`, `utm_*`, `_fbc`, `_fbp`, IP e navegador), do mesmo jeito que na
  página de pré-venda. Assim, a venda feita na conversa chega ao pixel do site ligada ao anúncio.
- **O pixel do site entra na página.** Ele dispara PageView ao abrir e Lead na primeira mensagem. O servidor manda
  o mesmo Lead, com o mesmo id e com o clique, e a Meta conta uma vez só.
- **`frase=` no endereço** deixa o texto do anúncio pronto no campo, como o texto pronto do WhatsApp.
- **Contato sem telefone recebe tudo no app.** O aviso de resposta pelo WhatsApp não é tentado para ele; a
  notificação no celular continua valendo.
- **O agente sabe quando a pessoa está escrevendo pelo app.** Nesse caso ele não pede para salvar o contato, não diz
  que o número vai sair do ar e não convida para o app. Para quem chegou sem telefone, também não pede o número, e o
  pagamento inteiro acontece no chat.

Migration 0999 (aditiva): a sessão da área ganha a origem "anuncio".
