# Piloto de tráfego — desenho

> Estado: **fase 1 completa** (modo sombra: o piloto observa, lembra, diz o que faria, se confere e
> manda a carta; não mexe em dinheiro). Este documento é o contrato das fases; cada fase entra num PR próprio e atualiza a
> tabela da seção 9.

## 1. O que é

Quem conecta a conta de anúncios e liga o piloto responde três perguntas — teto de gasto por dia,
quanto sobra de cada R$ 100 vendidos, quanto risco aceita — e o sistema passa a gerir o tráfego como
um gestor sênior: lê a conta toda hora, lembra de tudo o que aconteceu, decide pelo **lucro real** e
explica cada passo em português, com botão de desfazer.

A diferença que nenhuma ferramenta de anúncios tem: o AcassIA sabe **quem pagou de verdade** (livro
de vendas), quanto custou atender (custo da IA por conversa), se o número de WhatsApp aguenta mais
conversa (qualidade, limite) e onde a conversa trava (preço dito, chave Pix, pagamento). A ferramenta
de mercado decide pelo que a Meta diz; o piloto decide pelo que entrou no caixa.

Medido em 15/12/2026, na conta Nous: a Meta dizia 5,2× de retorno num anúncio cujo retorno real nos
14 dias era 3,0×; e a queda de vendas de 11–13/12 vinha da chave Pix com alerta de golpe, não dos
anúncios — um piloto que só olhasse a Meta teria pausado campanha boa.

## 2. A memória (o que separa gestor de regra)

O piloto não relê o histórico a cada decisão: ele mantém cadernos. Cada caderno é uma tabela da
organização (RLS por `organization_id`), escrita só pelo piloto e lida pela tela e pelo próprio piloto.

| Caderno | O que guarda | Fase |
|---|---|---|
| **Ficha viva** (`ads_piloto_fichas`) | Uma página por dia: o que roda, gasto, retorno real × Meta, o que mudou, o que o piloto faria, alertas | 1 |
| **Linha do tempo** (`ads_linha_do_tempo`) | Toda mudança na conta — quem fez (Gerenciador, AcassIA, a própria Meta), o antes e o depois | 1 |
| **Decisões** (`ads_piloto_decisoes`) | O que o piloto fez ou faria, por quê, com os números do momento — e depois o que aconteceu | 1 |
| Diário de testes | Hipótese, início, métrica, regra de parada, resultado | 4 |
| Biblioteca de aprendizados | "Vídeo vence imagem no 45+", com confiança, alcance e validade (aprendizado vence) | 4 |
| Memória do negócio | Teto, margem, risco, calendário do dinheiro (INSS, Bolsa Família), datas fortes | 2–3 |
| Memória do dono | O que ele desfez e por quê — o piloto não repete a decisão que o dono reverteu | 2 |

## 3. A rotina

| Ritmo | O que faz | Fase |
|---|---|---|
| **De hora em hora** | Puxa a linha do tempo da conta | 1 |
| **Todo dia (manhã)** | Ficha viva + decisões em sombra + aviso na Central + carta no WhatsApp da equipe | 1 |
| **Todo dia** | Julga as decisões de 8 dias atrás pelos 7 dias seguintes | 1b |
| **Toda semana** | Teste da regra nos últimos 60 dias | 1b |
| De hora em hora | Pulso: gasto fora do normal, número caiu, custo por conversa disparou, anúncio reprovado | 2 |
| Toda semana | Cansaço de criativo, testes que se formaram, próximo teste do laboratório | 4 |
| Todo mês | Revisão da biblioteca e do manual (o que mudou na Meta) | 5 |

## 4. Quem decide o quê

- **Dinheiro (orçamento, pausar, reativar): só regra determinística**, testável e reproduzível no
  histórico, sempre dentro das travas. A regra mora em `lib/piloto/` e é pura.
- **IA: diagnostica, explica e propõe** (hipótese de teste, roteiro de criativo). Proposta da IA passa
  pela regra antes de virar ação. A IA nunca mexe em dinheiro direto.

## 5. As decisões (fase 1, em sombra)

Base: `lib/anuncio/comparacao-por-anuncio.ts` (retorno real no período todo × 14 dias).

| Situação | O piloto faria |
|---|---|
| Anúncio fraco nas duas janelas (< 1,5×) | **Pausar o anúncio** |
| Era bom no total e caiu nos 14 dias | **Trocar o criativo** (variação nova; não pausa campeão em semana ruim) |
| Campanha ativa com retorno real ≥ 2× nos 14 dias | **Subir 20% o orçamento** |
| Campanha ativa com retorno real < 1,5× nos 14 dias | **Baixar 20% o orçamento** |
| Campanha boa (≥ 2× nos 14 dias) parada há mais de 6 h | **Avisar** (não reativa sozinho: quem pausou pode ter tido motivo) |

Sempre com o mínimo de dado: anúncio que gastou menos de R$ 50 e não vendeu nos 14 dias não é julgado.

## 6. As travas (valem para todas as fases)

1. Nunca passar do teto diário da organização. Nunca subir mais de 20% por dia por campanha.
2. Não mexer em campanha nas primeiras 72 h (aprendizado) nem julgar venda recente demais — a compra
   chega até 7 dias depois do clique.
3. **Freio:** custo por conversa dobrado, vendas sumindo de repente ou número de WhatsApp caído →
   o piloto congela e avisa. Dado quebrado não vira decisão.
4. Nunca pausar a única campanha que vende.
5. Toda ação: registrada na linha do tempo com motivo e com Desfazer (a rota de orçamento e veiculação
   já audita e já desfaz).
6. Criar campanha nova é sempre **pausado**, para o dono aprovar.

## 7. Os modos

| Modo | O que faz |
|---|---|
| **Desligado** | Nada |
| **Sombra** (fase 1) | Lê, lembra e diz o que faria. Não mexe |
| **Copiloto** (fase 2) | Propõe subir/baixar 20% e pausar anúncio fraco; **só executa com a aprovação** na tela do piloto. Só liga com ≥10 decisões julgadas e ≥70% de acerto nos últimos 60 dias |
| Piloto (fase 5) | Faz tudo dentro das travas |

O modo mora em `organizations.settings.piloto_trafego.modo`. A conta lida é a conta padrão da conexão
Meta Ads da organização.

## 8. Como saber se funciona

- **Decisões avaliadas:** cada decisão em sombra é reavaliada 7 dias depois (o anúncio que o piloto
  pausaria seguiu perdendo? a campanha que ele subiria seguiu boa?). A taxa de acerto aparece na ficha.
- **Teste no histórico** (fase 1b): roda a regra sobre os últimos 60 dias e mostra quanto teria
  rendido a mais ou a menos.
- Fase 5: uma parte pequena da verba fica fora do piloto como grupo de comparação.

## 9. Fases

| Fase | Entrega | Estado |
|---|---|---|
| **1** | Linha do tempo, ficha viva diária, decisões em sombra, aviso na Central | feito (#766) |
| **1b** | Tela do piloto (ligar/desligar, ficha, linha do tempo), avaliação das decisões, teste nos 60 dias, carta no WhatsApp | feito |
| **2** | Copiloto: Aprovar (executa na Meta), Recusar (o motivo vira memória: a mesma proposta não volta por 7 dias) e Desfazer em 24 h (subir e pausar); travas de assentamento (72 h depois da última mudança), teto diário de verba e memória do dono, aplicadas também no sombra. Regra em `lib/piloto/copiloto.ts`, rota `/api/v1/ads/piloto/decisoes/[id]`, migration 0985. Aprovação pelo WhatsApp fica para depois | feito |
| **3** | Calendário do dinheiro (força de cada dia da semana e do mês, medida nos últimos 91 dias do livro de vendas — nada fixo de nicho) e capacidade dos números (orçamento de leads do rodízio contra o ritmo dos anúncios com +20%): seguram subir verba em dia fraco ou com números cheios e baixar verba em dia forte; aparecem na ficha e na carta (`lib/piloto/momento.ts`) | feito |
| **4** | Laboratório: decisão "trocar criativo" → variação no Estúdio (voz das clientes + biblioteca) → anúncio PAUSADO ao lado do original → julgado pela receita real em 7 dias → aprendizado (`ads_piloto_testes`, migration 0984; regra em `lib/piloto/laboratorio.ts`). Liga por `piloto_trafego.laboratorio` | feito |
| 5 | Piloto completo, "organizar a conta com um clique", grupo de comparação | — |

## 10. Laço de retorno (sistema vivo)

- **Entrada:** Graph da Meta (atividades, insights, campanhas) + livro de vendas (`fn_resultado_por_anuncio`).
- **Saída:** três tabelas + aviso diário na Central (`agent_inbox_items`, título `Piloto de tráfego — …`).
- **Quando erra:** a decisão em sombra que não se confirmou em 7 dias aparece como erro na ficha e baixa
  a taxa de acerto; o modo copiloto (fase 2) só deve ser oferecido com taxa de acerto medida.
- **Laboratório (fase 4):** o teste que perde vira aprendizado ("o ângulo X PERDEU para A1: 0,8× contra 1,4×")
  que o Estúdio lê antes de gerar (`aprendizados()` em `lib/criativos/fontes.ts`); variação nunca ligada
  fecha sem veredito em 28 dias; geração ou subida que falha fecha o teste como `falhou`, com o motivo na tela.
- **Anti-morte:** cron horário `api/v1/cron/piloto-de-trafego`; falha de leitura vira linha de log e
  alerta na ficha do dia, nunca silêncio.

## 11. Medido no primeiro teste no histórico (15/12/2026, conta Nous)

85 decisões em 8 dias de decisão (um por semana, 60 dias). Só 9 tinham gasto suficiente nos 7 dias
seguintes para serem julgadas: a conta foi reestruturada muitas vezes (BMs caídas, campanhas
duplicadas), e anúncio parado depois não deixa veredito. Das 9, 8 se confirmaram; saldo estimado
R$ 896 a mais que a operação real. A amostra é pequena e a ficha diz isso — o copiloto (fase 2) espera
a taxa de acerto das decisões REAIS (não do teste) acumular.
