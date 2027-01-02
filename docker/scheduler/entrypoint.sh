#!/bin/sh
# Entrypoint do deskcomm-scheduler: escreve o crontab e entrega o PID 1 ao crond.
#
# Por que gerar em runtime em vez de assar o arquivo na imagem: o INTERNAL_SECRET
# só existe no .env do cliente, e o busybox crond não expande variáveis dentro da
# linha do cron. Então a expansão acontece aqui, uma vez, no start.
#
# O que MUDOU em relação ao `command:` inline do compose: não há mais
# `apk add --no-cache curl tzdata` a cada start. curl e tzdata vêm na imagem. O
# cron do cliente deixa de depender de a VPS ter internet e de o mirror do Alpine
# estar de pé no momento de um restart — que é justamente o momento em que a
# máquina está se recuperando de alguma coisa.
set -eu

if [ -z "${INTERNAL_SECRET:-}" ]; then
  echo "scheduler: INTERNAL_SECRET vazio — os crons responderiam 401 em silêncio." >&2
  echo "scheduler: confira a chave no .env e suba de novo." >&2
  exit 1
fi

# Constante, não configuração: `app` é o nome do serviço na rede interna do
# compose, e o scheduler não fala com mais nada. A primeira versão disto lia um
# `SCHEDULER_APP_ORIGIN` que o compose nunca repassava e nenhum template
# documentava — controle decorativo, que é pior que controle nenhum: quem o
# encontrasse no código o definiria no `.env` e não veria efeito.
APP_ORIGIN="http://app:3000"

# O crond executa cada linha por `/bin/sh -c`, então o segredo é REAVALIADO pelo
# shell na hora de disparar. Interpolá-lo cru dentro de aspas duplas fazia com
# que um `$` no valor virasse expansão de variável (o header sairia truncado, e
# todo cron responderia 401 em silêncio) e uma crase virasse substituição de
# comando — execução arbitrária a cada minuto. Medido com um segredo hostil: a
# versão com aspas duplas entregava `segrafaelmelgacoredo/Users/rafaelmelgaco…`,
# com o `whoami` EXECUTADO. Aqui o valor vai entre aspas SIMPLES, com as aspas
# simples internas escapadas — dentro delas o sh não interpreta nada.
SEGREDO_SEGURO="$(printf '%s' "$INTERNAL_SECRET" | sed "s/'/'\\\\''/g")"

# minuto|timeout|caminho — uma linha por cron. O caminho vai COMPLETO de
# propósito: o literal `api/v1/cron/<rota>` é o contrato que
# tests/unit/cron-routes-scheduled.test.ts (e mais dois) leem por grep — esse
# teste compara a lista com o diretório app/api/v1/cron, e rota criada sem
# agendamento reprova o CI.
# A agenda do Google entra com DUAS cadências, e elas são diferentes de propósito.
#
# RENOVAÇÃO a cada 10 min: o access_token do Google expira em cerca de 1h, e a
# rodada só renova quem está a menos de 15 min do vencimento. Dez minutos deixa
# pelo menos uma tentativa de folga dentro da janela — a 15 min, um tick atrasado
# já deixaria o token vencer. É barata: só toca conexão perto de expirar, e
# rodada vazia não audita.
#
# SYNC a cada 15 min, e NÃO na mesma cadência. Os custos são diferentes: renovar
# é uma requisição por conexão que está vencendo; sincronizar é uma por
# calendário, sempre. Colar as duas obrigaria a escolher entre renovar raro
# demais (e a agenda morre) ou sincronizar caro demais (e gasta cota do cliente).
#
# ⚠️ E o comentário fica AQUI, fora da string: dentro de CRONS= ele não seria
# comentário, seria DADO — e crase em prosa dentro de aspas duplas o shell
# EXECUTA. Foi o que quebrou o entrypoint na primeira tentativa desta linha.
CRONS="
* * * * *|240|api/v1/cron/prospecting
* * * * *|25|api/v1/cron/agent-dispatcher
* * * * *|25|api/v1/cron/followup-flow-worker
* * * * *|45|api/v1/cron/event-log-drain
* * * * *|25|api/v1/cron/routing-worker
* * * * *|25|api/v1/cron/recover-stuck-messages
* * * * *|240|api/v1/cron/publicacoes
*/5 * * * *|25|api/v1/cron/storage-redaction?limit=50
*/5 * * * *|25|api/v1/cron/snooze-watcher
*/5 * * * *|60|api/v1/cron/handoff-devolucao
# Risco de vida sem ninguém: e-mail e WhatsApp da equipe, até três vezes.
*/5 * * * *|60|api/v1/cron/alerta-de-risco
# A CAMPANHA. Minuto a minuto, e a rodada manda no máximo uma mensagem por
# número: é o cron que dá a cadência base, e o ritmo da campanha e do canal
# (channel_knobs + pacing_ledger) só sabem torná-la mais lenta.
* * * * *|45|api/v1/cron/campaign-worker
# O RESUMO DO PÓS-VENDA. Segunda, 12:17 UTC (manhã no Brasil): um aviso na Central de cada
# organização com catálogo ligado — ofertas, compras e receita da semana. Um por semana.
17 12 * * 1|60|api/v1/cron/resumo-pos-venda
# A META DO DIA. Todo dia, 11:07 UTC (08:07 no Brasil): um aviso na Central de cada organizacao
# com meta de receita - ontem contra a meta, o ritmo e o que falta por dia. Um por dia.
7 11 * * *|120|api/v1/cron/relatorio-da-meta
# OS PUBLICOS DE ANUNCIO. Todo dia, 10:17 UTC (07:17 no Brasil): troca na conta de anuncios as listas de
# compradoras, recompra e conversou-sem-comprar de quem ligou Atualizar sozinho. Vazio para quem nao ligou.
17 10 * * *|300|api/v1/cron/publicos-de-anuncio
# A SAUDE DA OPERACAO. De 5 em 5 minutos: IA sem responder, numero fora do ar ou sem receber, chave Pix
# recusada pelos bancos. Avisa so a mudanca (abriu / voltou) por e-mail e WhatsApp da equipe. Tres leituras de banco.
*/5 * * * *|60|api/v1/cron/saude-da-operacao
# O PLACAR DA SEMANA. Segunda, 11:13 UTC (08:13 no Brasil): os mesmos numeros toda semana contra a media das
# 4 anteriores, por e-mail, WhatsApp da equipe e Central. Um por semana.
13 11 * * 1|120|api/v1/cron/placar-semanal
# OS NUMEROS DOS POSTS. Todo dia, 09:37 UTC (06:37 no Brasil): visualizacoes, salvos e tempo assistido dos posts do
# Instagram conectado; na segunda, a licao da semana vira aviso na Central. Vazio para quem nao conectou.
37 9 * * *|300|api/v1/cron/numeros-dos-posts
# A VIGIA DE CONCORRENTES. Segunda, 12:33 UTC (09:33 no Brasil): lembra de olhar os anuncios das marcas
# acompanhadas. Vazio para quem nao cadastrou marca; nao repete enquanto o aviso anterior estiver aberto.
33 12 * * 1|120|api/v1/cron/vigia-de-concorrentes
# O PILOTO DE TRAFEGO (modo sombra). De hora em hora: puxa as mudancas da conta de anuncios para a
# linha do tempo e, uma vez por dia a partir das 7 h locais, abre a ficha viva com o que o piloto
# faria. Barato para quem nao ligou: uma consulta vazia.
23 * * * *|300|api/v1/cron/piloto-de-trafego
# OS LANÇAMENTOS EM GRUPOS. Minuto a minuto: é a rodada que manda os disparos
# vencidos aos grupos (com pausa entre um grupo e outro, dentro do orçamento de
# tempo) e a que abre o próximo grupo quando as vagas estão no fim. Barato quando
# não há lançamento ativo: duas consultas vazias.
* * * * *|45|api/v1/cron/lancamentos
# OS MARCOS DA CONVERSA. A cada 5 minutos: le as mensagens novas e grava quando
# uma oferta foi apresentada ou uma objecao apareceu (base do funil da conversa).
# Barato quando nao ha mensagem nova: duas consultas.
*/5 * * * *|60|api/v1/cron/marcos-da-conversa
*/5 * * * *|60|api/v1/cron/webhook-log-retention
*/5 * * * *|45|api/v1/cron/channel-health
*/10 * * * *|60|api/v1/cron/contact-avatars
*/10 * * * *|60|api/v1/cron/agenda-google-refresh
*/15 * * * *|90|api/v1/cron/agenda-google-sync
# A IDA. Cadência mais curta que a volta de propósito: quem marcou pela tela
# espera ver o compromisso no celular dele em minutos, e a ida é barata (só
# manda o que mudou). A volta é cara — varre calendário inteiro — e por isso
# roda a cada 15.
*/5 * * * *|60|api/v1/cron/agenda-google-push
# O LEMBRETE. A cada 5 minutos porque a antecedência é escolhida pelo dono no
# tipo de agendamento; uma varredura mais lenta transformaria avisar 30 minutos
# antes em avisar entre 30 e 45 minutos antes. Barato: só olha compromisso
# confirmado, futuro e ainda não avisado.
*/5 * * * *|45|api/v1/cron/agenda-reminder
*/15 * * * *|45|api/v1/cron/agenda-expira-pendentes
*/15 * * * *|60|api/v1/cron/risk-watcher
# O CASO PARADO. De hora em hora, e não a cada 5 minutos: o prazo é de 24h, e
# uma varredura mais frequente só gastaria consulta para descobrir o mesmo nada.
7 * * * *|60|api/v1/cron/case-stale-watcher
*/30 * * * *|60|api/v1/cron/contact-phones
17 * * * *|60|api/v1/cron/contact-proposals-watcher
23 * * * *|60|api/v1/cron/followup-sem-agente
# O ANIVERSÁRIO. De hora em hora, e não uma vez ao dia, porque quem decide o
# momento é o relógio de parede de CADA organização: a rodada só age naquela
# cujo fuso marca a hora de parabenizar. Uma varredura diária em UTC felicitaria
# no dia errado metade do mundo e de madrugada boa parte do resto. Barato: quem
# não configurou a automação não chega a ser varrido.
7 * * * *|60|api/v1/cron/contact-birthdays
# A DATA DO FUNIL (#989). Mesma cadência e mesmo motivo do aniversário: de hora
# em hora, e quem decide o momento é o relógio de parede de CADA organização —
# a rodada só age naquela que marca a hora da varredura. Minuto diferente do
# aniversário para as duas não disputarem a mesma batida num self-host pequeno.
23 * * * *|60|api/v1/cron/lead-date-field-due
# O AVISO DIÁRIO DA ÁREA DO CLIENTE (a carta do dia abriu). De hora em hora pelo mesmo motivo do
# aniversário: a rodada só age na empresa cujo relógio marca a hora do aviso. Minuto 2, longe das outras.
2 * * * *|60|api/v1/cron/area-avisos
# A RENOVAÇÃO DO PLANO DA SEMANA no cartão guardado (0954): cobra quem vence nas próximas 12 h.
# De hora em hora, minuto 41, longe das outras; a cobrança tem chave de idempotência por semana.
41 * * * *|60|api/v1/cron/area-planos
# A RECUPERAÇÃO DE QUEM VIU A PRÉVIA DO QUIZ E NÃO PAGOU (0960): 1º e-mail 1 h depois, 2º 23 h depois do 1º.
# De 15 em 15 minutos para a espera de 1 h não virar 2 h; a visita é marcada antes de mandar.
7,22,37,52 * * * *|60|api/v1/cron/area-quiz-recupera
# O canal mudo (doc 11, decisão B): varredura de banco, sem rede, com régua em
# DIAS. Diária e de madrugada porque o estado que ela lê muda em dias — de 5 em
# 5 minutos seriam 288 varreduras para nada, e o aviso chegaria na mesma hora.
50 5 * * *|60|api/v1/cron/canal-mudo-watcher
# O AVISO JÁ SUPERADO: o de alguém sem resposta fecha quando a conversa recebe resposta depois dele.
# De 30 em 30 minutos, minuto 17/47; varredura de banco, sem rede.
17,47 * * * *|60|api/v1/cron/central-superada
# O TOKEN DO INSTAGRAM vale 60 dias. Diária, de madrugada: renova quem vence nos
# próximos 15 dias — sem isto a regra de comentou-recebe-direct para de
# responder dois meses depois de a conta ser conectada, sem ninguém ter mexido.
13 4 * * *|60|api/v1/cron/instagram-tokens
# O TOKEN DO NÚMERO OFICIAL (configuração de 60 dias da Meta). Diária: renova quem
# vence nos próximos 20 dias — sem isto o número para de enviar e receber no dia
# em que o token vence.
23 4 * * *|60|api/v1/cron/meta-tokens
# A FRANQUIA DE CONVERSAS DO PLANO. De hora em hora: conta as conversas da IA no
# ciclo de cada assinatura e informa à Stripe o que passou da franquia. Sem
# planos pela Stripe ou sem franquia no catálogo, a rodada não faz nada.
17 * * * *|120|api/v1/cron/excedente-de-conversas
0 12 * * *|60|api/v1/cron/lgpd-sla-watcher
30 3 * * *|120|api/v1/cron/kb-conversations-batch
15 4 * * *|60|api/v1/cron/sync-model-catalog
40 4 * * *|120|api/v1/cron/data-retention
# AS RECORRÊNCIAS. Uma vez ao dia é o bastante: o que ela gera é uma conta a
# pagar, e a diferença entre nascer às 5h ou às 17h não muda nada para quem paga.
# Barato: uma consulta por instalação, e quem não tem molde nenhum sai na hora.
50 5 * * *|60|api/v1/cron/recurring-entries
"

# CRONTAB_PATH é ponto de injeção do teste (tests/shell/scheduler-entrypoint.test.sh).
# Sem ele este script só seria exercitável dentro de um contêiner — e o único
# artefato executável novo desta entrega ficaria sem gate nenhum, que foi
# exatamente o achado da revisão adversarial.
DESTINO="${CRONTAB_PATH:-/etc/crontabs/root}"

umask 077
: > "$DESTINO"
echo "$CRONS" | while IFS='|' read -r quando timeout rota; do
  [ -n "$rota" ] || continue
  # O corpo vai para /dev/null; a FALHA vai para o log do contêiner (o stderr do
  # PID 1, que é o que `docker logs` mostra). Antes as duas iam para /dev/null, e
  # um cron respondendo 500 ou estourando o tempo a cada minuto não deixava rastro
  # em lugar nenhum (achado do pente fino de 20/12/2026).
  printf '%s curl -fsS -o /dev/null -m%s -H '"'"'Authorization: Bearer %s'"'"' "%s/%s" 2>/proc/1/fd/2 || echo "scheduler: cron falhou: %s" >/proc/1/fd/2\n' \
    "$quando" "$timeout" "$SEGREDO_SEGURO" "$APP_ORIGIN" "$rota" "$rota" >> "$DESTINO"
done

exec crond -f -l 2
