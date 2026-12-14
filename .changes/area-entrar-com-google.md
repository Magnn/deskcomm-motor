---
impacto: capacidade_nova
secao: adicionado
titulo: A área do cliente ganha o botão "Entrar com Google"
---

Quem chega à área do cliente pode entrar ou criar a conta com um toque, pelo Google, além do código no e-mail e do link pessoal. Se já existe ficha com o e-mail confirmado pelo Google, a pessoa entra nela; se ela estava dentro pelo link pessoal e a ficha não tinha e-mail, o e-mail do Google passa a ser o dela (da próxima vez ela entra sem link); se não existe ficha, a conta é criada. Dentro da área, o cartão "guarde seu acesso" também oferece o Google.

Para ligar, crie no Google Cloud um app OAuth próprio (tipo Aplicativo da Web, escopos openid, email e profile, com o nome da sua marca na tela de consentimento), registre a URI de redirecionamento `<domínio da área>/api/v1/area/publica/<slug da organização>/google/callback` e preencha `AREA_GOOGLE_CLIENT_ID` e `AREA_GOOGLE_CLIENT_SECRET`. Sem elas, nada muda.
