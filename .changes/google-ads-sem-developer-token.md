---
impacto: nada_mudou
secao: corrigido
titulo: Conectar o Google Ads não pede mais o developer token, descontinuado pelo Google
---

O Google descontinuou o developer token da Google Ads API em 9 de setembro de 2026: o nível de acesso passou a ser do projeto do Google Cloud que criou o cliente OAuth. Sem o token, a tela de Conversões dizia que o Google Ads não estava configurado e o botão de conectar não aparecia. Agora bastam o ID e a chave do cliente OAuth (`GOOGLE_ADS_OAUTH_CLIENT_ID` e `GOOGLE_ADS_OAUTH_CLIENT_SECRET`); a variável `GOOGLE_ADS_DEVELOPER_TOKEN` é ignorada. Para enviar conversões de contas reais, peça o acesso de Exploração em Google Cloud › Google Ads API › Visão geral.
