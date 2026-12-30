/**
 * Paths that bypass auth check in middleware.
 * Match precedence: array order. First match wins.
 */
export const PUBLIC_PATHS: RegExp[] = [
  /^\/$/,
  /^\/login(\/.*)?$/,
  /^\/signup$/,
  /^\/auth\/confirm$/,
  // A VOLTA DA ENTRADA COM GOOGLE (issue #1388). Quem chega aqui é o NAVEGADOR
  // que o Google devolveu, via 302 do GoTrue — navegação vinda de outro site,
  // onde o cookie de sessão (`sameSite: "strict"`) não viaja por definição.
  // Sem esta linha o `proxy` responde 307 para `/login` antes de a rota
  // existir, e o fluxo NUNCA completa: mesma classe medida na v1.8.0, em
  // produção, com o callback da agenda (`GET /api/v1/agenda/google/callback`
  // → 401 `unauthenticated`).
  //
  // A identidade NÃO vem da sessão: vem do `code` que o GoTrue assinou, trocado
  // por sessão DENTRO da rota (`exchangeCodeForSession`), que só fecha se o
  // verificador de PKCE gravado na ida voltar — em cookie `Lax`, ver
  // `createClientDeEntradaComGoogle`. Âncora `$` de propósito: nenhum sub-path
  // futuro nasce público de carona.
  /^\/auth\/callback$/,
  // Retorno de OAuth social: documento público sem efeitos que reconecta a
  // navegação interna para manter os cookies de sessão sob SameSite=Strict.
  /^\/auth\/social-return$/,
  // Volta da página de cadastro do provedor parceiro (conexão do número por um
  // clique): mesma natureza da linha acima — documento sem efeito que só repassa
  // à tela autenticada. O segmento é o estado assinado, no formato exato de
  // `FORMATO_DO_ESTADO` (lib/channels/estado-da-volta.ts): nenhum outro sub-path
  // nasce público de carona.
  /^\/auth\/partner-return\/[A-Za-z0-9_-]{20,600}\.[0-9a-f]{64}$/,
  // Idem, para a volta do link de cadastro do segundo parceiro.
  /^\/auth\/link-return\/[A-Za-z0-9_-]{20,600}\.[0-9a-f]{64}$/,
  /^\/403$/,
  /^\/admin\/forbidden$/,
  /^\/404$/,
  /^\/500$/,
  /^\/503$/,
  /^\/api\/v1\/health$/,
  /^\/api\/v1\/webhooks\//,
  /^\/api\/v1\/cron\//,
  // Landing page de captura de clique do Google Ads (migration 0306). Quem
  // chega aqui é o NAVEGADOR de quem clicou no anúncio — nunca tem, e não
  // pode ter, cookie de sessão nossa. Sem esta linha o proxy devolve 401
  // antes de a rota existir, e todo clique pago vira um erro em vez de um
  // redirect pro WhatsApp. Âncorado num segmento só (`[^/]+$`): um sub-path
  // futuro sob `/google/` não nasce público de carona.
  /^\/api\/v1\/anuncios\/google\/[^/]+$/,
  // A irmã do Meta (UTMs + fbclid → WhatsApp com `[ref:]`). Ficou de fora quando a rota nasceu: medido em
  // 20/10/2026, o botão de landing apontado para ela recebia 401 do proxy e o lead nem chegava ao WhatsApp.
  /^\/api\/v1\/anuncios\/meta\/[^/]+$/,
  // Heartbeat do agente do host (bearer INTERNAL_SECRET/INTERNAL_CRON_SECRET,
  // checado dentro da própria rota) — sem cookie de sessão, igual /cron/.
  /^\/api\/v1\/system\/agent$/,
  // Provisionamento de organização por sistema externo: Bearer do segredo da
  // instalação (`TENANT_PROVISIONING_SECRET`), checado dentro da rota, que
  // responde 404 enquanto o segredo não existe. Sem cookie, igual /cron/.
  /^\/api\/v1\/tenants\/provision$/,
  // Assinatura (pagou → libera; deixou de pagar → suspende): mesma guarda e
  // mesmo segredo do provisionamento, checados dentro da rota.
  /^\/api\/v1\/tenants\/subscription$/,
  // O mesmo, vindo direto da Cakto: quem prova a origem é a assinatura do aviso
  // (segredo do webhook), conferida dentro da rota — 404 enquanto não configurada.
  /^\/api\/v1\/tenants\/subscription\/cakto$/,
  // O link único de um lançamento em grupos: quem clica vem do anúncio, sem
  // conta. A rota só devolve o convite de UM grupo (ou uma página curta) — o slug
  // não abre nada mais do lançamento. Limite por IP dentro da própria rota.
  /^\/g\/[a-z0-9-]+$/,
  // A ÁREA DO CLIENTE (migration 0928). Quem chega é o COMPRADOR, que não tem e
  // não pode ter usuário no Auth — um usuário do Auth atravessaria este proxy
  // como se fosse da equipe. A identidade dele é o cookie `area_<org>`, cujo
  // hash mora em `area_sessoes` e é conferido DENTRO de cada página e rota
  // (`lib/area-do-cliente/sessao.ts`). Organização com a área desligada
  // responde 404. "Público" aqui é "o proxy não decide", nunca "sem
  // autenticação". Ancorado no slug da organização.
  /^\/c\/[a-z0-9][a-z0-9-]{1,62}(\/.*)?$/,
  // A voz das práticas guiadas da área: áudio fixo do produto, igual para todas, sem nada de cliente.
  /^\/area-voz\/[a-z0-9-]+\/[a-z0-9]+\.mp3$/,
  // A PÁGINA DO PIX que vai na conversa (`lib/pagamentos/pagina-do-pix.ts`): quem abre é quem vai pagar,
  // sem conta. O direito é saber o id da cobrança; a página lê a cobrança com a chave da organização do
  // caminho e só mostra o que a própria Stripe mostraria. Ancorado nos dois segmentos.
  /^\/pix\/[0-9a-f-]{36}\/pi_[A-Za-z0-9]{8,64}$/,
  // O DESCADASTRO do e-mail de campanha (migration 0973): quem abre é quem recebeu o e-mail, e o POST de um
  // clique vem do PROVEDOR de e-mail (RFC 8058) — nenhum dos dois tem cookie. O direito é o token assinado
  // (`lib/campanhas/email.ts`), conferido dentro da rota. Ancorado no formato `<base64url>.<hmac base64url>`.
  /^\/descadastro\/[A-Za-z0-9_-]{20,600}\.[A-Za-z0-9_-]{43}$/,
  /^\/api\/v1\/publico\/descadastro\/[A-Za-z0-9_-]{20,600}\.[A-Za-z0-9_-]{43}$/,
  /^\/api\/v1\/area\/publica\/[a-z0-9][a-z0-9-]{1,62}\/(codigo|codigo\/confirmar|eventos|email|diario|aniversario|circulo|circulo\/conteudo|circulo\/pergunta|plano-semanal|presente|ano-pessoal|ano-pessoal\/gerar|mensagens|chat|chat\/arquivo|conversa|etapas|leituras|creditos|avisos|perfil|manha|manha\/voz|sinais|memoria|simpatias|contribuicao|sinastria|passo|pratica|lead|sair|compras-recentes|mapa|mapa\/cidades|google|google\/callback)$/,
  // Os quizzes de uma pessoa (0943): o pedido e o pedido pelo id; o direito é o segredo do pedido, conferido na rota.
  // "par" (O Retrato do Par, 22/10) faltava aqui: o pedido do quiz em destaque levava 401 do proxy até 02/11.
  // `/entrar`: quem pagou entra na área já logada (`lib/area-do-cliente/entrada-pela-compra.ts`).
  /^\/api\/v1\/area\/publica\/[a-z0-9][a-z0-9-]{1,62}\/quiz\/(prosperidade|caminhos|par|sombra)(\/[0-9a-f-]{36}(\/(entrar|voz))?)?$/,
  // A leitura do quiz DENTRO da área ("Suas leituras"): escrever a que falta; a sessão da área é o direito.
  /^\/api\/v1\/area\/publica\/[a-z0-9][a-z0-9-]{1,62}\/quiz-leituras\/[0-9a-f-]{36}$/,
  // O quiz da sinastria (0942): o pedido pelo id (UUID); quem prova o direito é o segredo do pedido, conferido na rota.
  /^\/api\/v1\/area\/publica\/[a-z0-9][a-z0-9-]{1,62}\/sinastria\/[0-9a-f-]{36}(\/(entrar|voz))?$/,
  // A Mesa de leituras (0937): uma leitura pelo id (UUID), revelar e ouvir. Faltava aqui desde o PR #335
  // e o proxy respondia 401 antes da rota — comprar leitura e créditos falhava em produção (achado em
  // 19/10/2026). `area-publica-atravessa-o-proxy.test.ts` cobra que TODA rota da área esteja liberada.
  /^\/api\/v1\/area\/publica\/[a-z0-9][a-z0-9-]{1,62}\/leituras\/[0-9a-f-]{36}(\/(revelar|voz))?$/,
  // A leitura da mão (0951): mandar a foto, a leitura pelo id (UUID) e liberar o resto; a sessão da área é o direito.
  // A interpretação de sonhos (0952): contar o sonho, ele pelo id (UUID), e liberar o resto; a sessão da área é o direito.
  /^\/api\/v1\/area\/publica\/[a-z0-9][a-z0-9-]{1,62}\/sonho(\/[0-9a-f-]{36}(\/liberar)?)?$/,
  /^\/api\/v1\/area\/publica\/[a-z0-9][a-z0-9-]{1,62}\/mao(\/[0-9a-f-]{36}(\/(liberar|voz|outra|pergunta))?)?$/,
  // A leitura do mapa astral (0959): pedir a leitura, ela pelo id (UUID), e liberar o resto; a sessão da área é o direito.
  /^\/api\/v1\/area\/publica\/[a-z0-9][a-z0-9-]{1,62}\/mapa\/leitura(\/[0-9a-f-]{36}(\/liberar)?)?$/,
  // A meditação da semana falada (sem migration: o áudio fica no Storage); a sessão da área é o direito.
  /^\/api\/v1\/area\/publica\/[a-z0-9][a-z0-9-]{1,62}\/meditacao$/,
  // A vela de 7 dias (0957): acender e marcar a graça; a sessão da área é o direito.
  /^\/api\/v1\/area\/publica\/[a-z0-9][a-z0-9-]{1,62}\/vela(\/[0-9a-f-]{36}\/graca)?$/,
  // O "Aconteceu?" (0987): a resposta sobre o resultado da compra; a sessão da área é o direito.
  /^\/api\/v1\/area\/publica\/[a-z0-9][a-z0-9-]{1,62}\/aconteceu$/,
  // A entrada pelo plano de 7 dias (0955): o pedido sem cadastro; `/entrar` com o segredo do pedido é o direito.
  /^\/api\/v1\/area\/publica\/[a-z0-9][a-z0-9-]{1,62}\/entrada(\/[0-9a-f-]{36}\/entrar)?$/,
  // A pergunta de quem GANHOU o presente: sem cadastro; o código de 32 caracteres é o direito.
  /^\/api\/v1\/area\/publica\/[a-z0-9][a-z0-9-]{1,62}\/presente\/[A-Za-z0-9_-]{32}$/,
  // Relógio Hobby (GitHub Actions / cron-job.org). Auth é Bearer na própria
  // rota — sem isto o proxy devolve 401 e o follow-up waiting_reply nunca anda.
  /^\/api\/v1\/system\/relogio\/tick$/,
  // VOLTAS DE CONSENTIMENTO OAuth. O provedor devolve o NAVEGADOR para cá, e
  // essa navegação vem de outro site — o cookie de sessão é `sameSite: "strict"`
  // e, por definição, não viaja nela. Sem estas duas linhas o `proxy` responde
  // 401 antes de a rota existir, e o fluxo NUNCA completa: medido na v1.8.0, em
  // produção, `GET /api/v1/agenda/google/callback` → 401 `unauthenticated`.
  //
  // A identidade não vem da sessão e sim do `state` assinado (HMAC de
  // `INTERNAL_SECRET`), com nonce de uso único; no caso do Google, somado a um
  // cookie de vínculo `SameSite=Lax` (`lib/agenda/google/vinculo.ts`) que prova
  // que o navegador que volta é o que saiu. Mesma natureza de
  // `/api/v1/system/relogio/tick`, logo acima: a auth mora DENTRO da rota.
  //
  // Ancorados com `$` de propósito — `/^\/api\/v1\/agenda\/google\// deixaria
  // qualquer sub-path futuro nascer público de carona.
  /^\/api\/v1\/agenda\/google\/callback$/,
  // Volta do consentimento do Instagram. Mesma natureza: a organização vem do
  // `state` assinado (`lib/channels/instagram/estado.ts`), não da sessão.
  /^\/api\/v1\/instagram\/oauth\/callback$/,
  // Volta do login do Facebook que conecta a página do Messenger. Mesma natureza:
  // a organização vem do `state` assinado (`lib/channels/messenger/estado.ts`).
  /^\/api\/v1\/messenger\/oauth\/callback$/,
  // Volta do consentimento do Pinterest (calendário de posts). Mesma natureza: a organização vem do `state`
  // assinado com a finalidade "pinterest" (`lib/channels/pinterest/app.ts`).
  /^\/api\/v1\/pinterest\/oauth\/callback$/,
  // Volta do consentimento do TikTok: a organização vem do `state` com a finalidade "tiktok" (`lib/channels/tiktok/app.ts`).
  /^\/api\/v1\/tiktok\/oauth\/callback$/,
  // Volta do consentimento do Google Ads. Mesma natureza das duas linhas
  // acima: a identidade vem do `state` assinado
  // (`lib/plataformas-de-anuncio/google/estado.ts`), não da sessão — quem
  // volta do Google não tem, e não pode ter, o cookie.
  /^\/api\/v1\/plataformas-de-anuncio\/google\/callback$/,
  // Volta do login do Facebook que conecta o Meta Ads. Mesma natureza: a
  // organização vem do `state` assinado (`lib/plataformas-de-anuncio/meta/login.ts`).
  /^\/api\/v1\/plataformas-de-anuncio\/meta\/callback$/,
  /^\/api\/v1\/integrations\/nuvemshop\/callback$/,
  /^\/api\/internal\//,
  /^\/api\/mcp(\/.*)?$/,
  // GET /api/v1/contacts aceita SESSÃO ou Bearer `dsk_...` (api_tokens) — a
  // MESMA dualidade de `/api/mcp` acima. Sem esta entrada, o proxy responde
  // 401 antes de o Bearer chegar à rota, porque `getUser()` aqui só enxerga
  // cookie. A auth de verdade (sessão OU token, org nunca vinda do cliente)
  // mora DENTRO da rota (`app/api/v1/contacts/route.ts`), igual aos casos de
  // `/api/v1/system/agent` e `/api/v1/cron/` acima — "público" aqui quer dizer
  // "o proxy não decide", não "sem autenticação". Ancorado com `$`: só o
  // `GET` da listagem, não `/api/v1/contacts/[id]` nem `/import`, que ainda
  // não têm suporte a Bearer.
  /^\/api\/v1\/contacts$/,
  // ENVIO SERVER-TO-SERVER. Mesma dualidade de `/api/v1/contacts` acima, com
  // `mcp:write` em vez de `mcp:read`: sessão de navegador OU Bearer `dsk_…`,
  // resolvidos por `lib/api/auth-dual.ts` DENTRO de cada rota, com a org saindo
  // da linha do token e nunca do corpo. Existem porque quem envia por aqui não
  // tem navegador: o gateway do CRM em absorção e integrações de servidor.
  //
  // Ancoradas com `$` de propósito. `/^\/api\/v1\/messages/` sem âncora daria
  // carona a `/api/v1/messages/[id]`, que NÃO tem suporte a Bearer.
  /^\/api\/v1\/messages$/,
  // ATUALIZAR LEAD SERVER-TO-SERVER. Mesma dualidade de `/api/v1/messages`
  // acima: sessão de navegador OU Bearer `dsk_…`, resolvidos por
  // `lib/api/auth-dual.ts` DENTRO da rota (`app/api/v1/leads/[id]/route.ts`).
  // Existe para a integração de monitoramento processual (n8n consultando
  // Escavador/Jusbrasil/Codilo/Judit), que não tem navegador.
  //
  // O segmento é uma FORMA DE UUID, nunca `[^/]+` — `/api/v1/leads/` tem
  // irmãos literais no mesmo nível (`bulk`, `at-risk`, `import`, `proposals`,
  // `reactivations`) que `[^/]+$` alcançaria por engano, tornando-os "públicos"
  // (proxy não decide) quando nenhum deles tem suporte a Bearer.
  /^\/api\/v1\/leads\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  // MARCAR/REMARCAR/CANCELAR COMPROMISSO SERVER-TO-SERVER. Mesma dualidade dos
  // dois de cima: sessão OU Bearer `dsk_…`, resolvidos por `lib/api/auth-dual.ts`
  // DENTRO da rota (`app/api/v1/agenda/agendamentos/route.ts`, função
  // `despachar`). `GET` (listar) segue só-sessão — este path cobre os quatro
  // verbos porque o proxy filtra por PATH, não por método; quem decide o
  // método é a própria rota, como sempre foi.
  /^\/api\/v1\/agenda\/agendamentos$/,
  /^\/api\/v1\/conversations\/open-with-contact$/,
  // Upload outbound: primeiro passo do envio de MÍDIA por token. Sem ele, o
  // cartão de fidelidade (a única das automações que não é texto) não teria
  // como sair depois do corte de gateway.
  /^\/api\/v1\/conversations\/[^/]+\/media$/,
  /^\/_next\//,
  /^\/favicon\.ico$/,
  // O ícone da aba (`app/icon.tsx`), que o `<head>` de TODA página pede —
  // inclusive o do `/login`, antes de existir sessão. Precisa de entrada
  // própria porque o matcher do `proxy.ts:128` só dispensa caminho COM
  // extensão: `/favicon.ico` passa por ele, `/icon` não. Medido em produção
  // antes desta linha: `GET /icon` → 307 para `/login?next=%2Ficon`, enquanto
  // `/icon.png` (inexistente) devolvia 404 — a diferença é só a extensão.
  /^\/icon$/,
  /^\/manifest\.webmanifest$/,
  /^\/team\/accept-invite\/.+$/,
  /^\/account-suspended$/,
  // OS MOLDES DE E-MAIL DO GoTrue. Quem busca é o GoTrue, um processo de
  // terceiro que não tem — nem pode ter — sessão nossa. O conteúdo é HTML com
  // placeholders Go (`{{ .TokenHash }}`) mais nome, cor e logo da instalação,
  // que já aparecem na tela de login sem sessão. Sem esta linha o `proxy`
  // devolve 307 para `/login` e o GoTrue manda a TELA DE LOGIN dentro do
  // e-mail — o modo de falha exato que esta rota existe para acabar.
  //
  // Âncorado nos dois nomes: `/^\/email-templates\//` deixaria qualquer
  // sub-path futuro nascer público de carona.
  /^\/email-templates\/(confirmation|recovery)$/,
  // Documentos legais. O checkbox obrigatório de `/onboarding/welcome` linka os
  // dois, e o aceite acontece antes de a pessoa ter qualquer coisa no sistema —
  // exigir sessão para LER o que se está aceitando inverte a ordem. Âncorado nos
  // dois nomes de propósito: `/^\/legal/` deixaria qualquer sub-path futuro
  // nascer público de carona. `data-deletion` é a terceira: a Meta exige a URL
  // de instruções de exclusão no app, e o revisor a abre sem sessão.
  /^\/legal\/(terms|privacy|data-deletion)$/,
  // O SITE PÚBLICO de quem vende o serviço (`lib/site-publico/site.ts`): os guias, o resumo para
  // assistentes de IA (llms.txt) e a imagem de compartilhamento. Quem lê é buscador e robô de IA, que
  // nunca têm sessão — sem estas linhas o proxy devolvia 307 para o login (medido em 23/10/2026 no
  // `/llms.txt`). As páginas respondem 404 onde a instalação não vende o serviço. `robots.txt` e
  // `sitemap.xml` já passam pelo matcher do `proxy.ts`.
  /^\/guias(\/[a-z0-9-]+)?$/,
  /^\/llms(-full)?\.txt$/,
  /^\/opengraph-image$/,
];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((re) => re.test(pathname));
}
