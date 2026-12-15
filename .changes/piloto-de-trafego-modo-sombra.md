---
impacto: capacidade_nova
secao: adicionado
titulo: Piloto de tráfego em modo sombra
---
Primeira fase do piloto de tráfego (desenho em `docs/features/piloto-de-trafego.md`). Com `organizations.settings.piloto_trafego.modo = "sombra"` e uma conta de Meta Ads conectada, uma rotina de hora em hora guarda na linha do tempo cada mudança feita na conta (quem fez, por qual aplicativo, o antes e o depois). Uma vez por dia, a partir das 7 h, ela abre na Central a ficha do dia: gasto e retorno real dos últimos 14 dias ao lado do retorno que a Meta informa, alertas (por exemplo, nenhuma campanha com gasto ligada) e o que o piloto faria (pausar anúncio, trocar criativo, subir ou baixar 20% do orçamento). Nesta fase nada é alterado na conta. A migration 0983 cria as três tabelas dessa memória, e o agendador ganha a rotina `piloto-de-trafego`.
