---
impacto: nada_mudou
secao: corrigido
titulo: Propostas, campanhas, LGPD e painéis enxergam além de mil registros
---
O servidor de dados entrega no máximo 1.000 linhas por consulta e corta o resto sem avisar, e uma lista grande de identificadores numa consulta estoura o tamanho do pedido. Em organizações grandes isso deixava várias telas com um pedaço arbitrário dos dados. Corrigido em todos os pontos encontrados:
- **Próximas ações para aprovar:** considera todos os negócios e propostas; a contagem mostra o total real e a lista traz as 500 mais antigas.
- **Público de campanha:** respeita o limite até 5.000 pessoas, inclui todos os contatos de um funil grande, aceita listas grandes de incluídos e excluídos, e não deixa ninguém entrar em duas campanhas vivas ao mesmo tempo.
- **Anonimização (LGPD):** redige todas as atividades de um contato, mesmo quando passam de mil.
- **Painel de uso da plataforma:** soma mensagens, conversas e custo de IA de verdade (mostrava no máximo mil de cada).
- **Painel de vendas:** a tabela de vendas não perde nome nem canal quando o período tem centenas de clientes.
- **Configurações › Tokens:** as credenciais temporárias que o agente cria a cada atendimento não aparecem mais na lista e não escondem os tokens criados por pessoas.
- **Agendador:** quando uma rotina automática falha ou estoura o tempo, o motivo aparece no log do contêiner `scheduler` (antes ia para o lixo, sem deixar rastro).
- **Área do cliente:** "convidar compradoras em lote" e a lista de mensagens seguem funcionando com centenas de clientes (o pedido único passava do tamanho máximo).
- **Radar de risco e estúdio de criativos:** a visão do atendente e a contagem de contatos e compradoras por anúncio não caem nem cortam em mil.
