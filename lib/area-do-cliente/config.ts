/**
 * A configuração da área do cliente de uma organização: mora em
 * `organizations.settings.area` (jsonb), escrita só por
 * `PUT /api/v1/area/config` (manager+).
 *
 * Desligada por padrão: a página pública responde "não encontrada" até a
 * empresa ligar — ninguém descobre uma área vazia por adivinhar o endereço.
 */
import { z } from "zod";

import { MOEDAS_INTERNACIONAIS, precoInternacionalSchema } from "@/lib/preco/tipos";

import { caminhoDoAudioDaAreaSchema } from "./depoimentos";
import { caminhoDaMidiaSchema } from "./midia";
import { FORMA_DO_DOMINIO_DA_AREA, FORMA_DO_SLUG_DA_AREA } from "./vocabulario";

export const configDaAreaSchema = z.strictObject({
  ativo: z.boolean().default(false),
  /**
   * O ENDEREÇO PÚBLICO da área: `/c/<apelido>` abre a mesma área que `/c/<slug>`. O slug da organização
   * costuma ser o nome de quem criou a conta, e não se troca (é a chave do cookie, do app instalado e dos
   * links já enviados); o apelido é o nome que vai em anúncio e em link novo. Único na instalação —
   * conferido no PUT contra os slugs e os apelidos das outras organizações.
   */
  apelido: z
    .string()
    .trim()
    .toLowerCase()
    .regex(FORMA_DO_SLUG_DA_AREA, "só letras minúsculas, números e hífen (ex.: cigana-esmeralda)")
    .optional(),
  /**
   * O DOMÍNIO PRÓPRIO da área (ex.: `https://www.example.com`): a origem de todo link que sai dela
   * (conversa, convite, presente). O domínio tem de apontar para esta instalação; o proxy é quem
   * decide o que serve nele. Vazio = o endereço da instalação.
   */
  dominio: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v) => v.replace(/\/+$/, ""))
    .pipe(z.string().regex(FORMA_DO_DOMINIO_DA_AREA, "só a origem, com https (ex.: https://www.example.com)"))
    .optional(),
  /** Título no topo da área. Vazio = o nome de exibição da organização. */
  titulo: z.string().trim().max(60).optional(),
  /** A frase abaixo do "Olá". */
  boas_vindas: z.string().trim().max(200).optional(),
  /**
   * O número do botão "Falar com a gente", só dígitos com DDI. Fica AQUI e não
   * no canal: quando o número muda (ou cai), muda num lugar só e nenhum cliente
   * fica sem contato.
   */
  whatsapp: z
    .string()
    .trim()
    .regex(/^\d{10,15}$/, "só números, com DDI e DDD (ex.: 5569999999999)")
    .optional(),
  /**
   * Mostra a carta do dia (o baralho da leitura, `lib/leitura/baralho.ts`). Só
   * faz sentido para quem tem as fotos das cartas no Storage — por isso desligada
   * por padrão.
   */
  carta_do_dia: z.boolean().optional(),
  /**
   * O HOJE REDESENHADO (estudo de 22/12/2026, itens 8 a 15): uma ação só na primeira tela (a resposta não lida ou a
   * carta, sem nada por cima), a conversa sem o "Opcional", as três perguntas depois da primeira carta, o fim da
   * visita com um laço para amanhã, a primeira semana com o primeiro passo já marcado, os sinais mais marcados
   * primeiro, a manhã fora da prateleira para quem não tem o plano e, com o Círculo ligado, a oferta do Círculo depois
   * da carta lida (`ofertaDoCirculoNoPico`, item 14). Ausente = desligado: liga depois de ler o A/B do Hoje
   * (#837/#847/#850).
   */
  hoje_redesenhado: z.boolean().optional(),
  /**
   * A TRAVESSIA (`estrela.ts`, 28/12/2026): as práticas guiadas, a começar pela Respiração da Estrela. `ativo` abre
   * para todas; antes disso só abre para `contatos_de_teste` (ids de contato). Ausente = ninguém vê.
   */
  travessia: z
    .strictObject({
      ativo: z.boolean().default(false),
      contatos_de_teste: z.array(z.string().uuid()).max(20).default([]),
    })
    .optional(),
  /**
   * O WHATSAPP QUE COBRA VAI PARA O APP (22/12/2026, pedido do dono: "mensagem cobrada não pode mais ser enviada").
   * Ligado: quando o canal passa a cobrar cada mensagem desta conversa (o provedor carimbou `billing_type = 'regular'`,
   * ver `economia-de-mensagem-cobrada.ts`), a resposta fica no chat do app e pelo canal sai só o aviso com o link
   * pessoal, no máximo um a cada `HORAS_ENTRE_AVISOS_DE_SAIDA` (`canal-da-resposta.ts`). Ausente = desligado.
   */
  so_app_quando_cobrado: z.boolean().optional(),
  /**
   * Mostra no Catálogo os números de WhatsApp ativos (nome e foto do perfil de cada um). Ausente = mostra,
   * como sempre foi. Desligar serve a quem tem vários números da MESMA guia: três cartões com nomes e rostos
   * diferentes confundem quem acabou de conhecer a guia no cartão grande.
   */
  catalogo_whatsapp: z.boolean().optional(),
  /**
   * O Círculo: a assinatura mensal da área (conteúdo do mês + uma pergunta por
   * mês, pela IA). Cobra pela Stripe da organização; desligado por padrão.
   */
  circulo: z
    .strictObject({
      ativo: z.boolean().default(false),
      nome: z.string().trim().min(1).max(40).default("Círculo"),
      preco_cents: z.number().int().min(100).max(1_000_000).default(2900),
    })
    .optional(),
  /**
   * O Plano da Semana (`lib/area-do-cliente/plano-semanal.ts`, 0953): a assinatura de entrada, por 7 dias — a
   * pergunta da semana na Mesa e um sonho interpretado inteiro. Reais com Pix ou cartão; dólar e euro no cartão.
   */
  plano_semanal: z
    .strictObject({
      ativo: z.boolean().default(false),
      nome: z.string().trim().min(1).max(40).default("Plano da Semana"),
      preco_cents: z.number().int().min(100).max(1_000_000).default(500),
      precos_internacionais: z.array(precoInternacionalSchema).max(MOEDAS_INTERNACIONAIS.length).optional(),
      /** Créditos de boas-vindas de quem entra pela página (`entrada.ts`, 0955). Só valem com os créditos ligados. */
      creditos_de_entrada: z.number().int().min(0).max(1000).optional(),
    })
    .optional(),
  /** O presente: uma pergunta de tarô que o cliente compra para dar a alguém. */
  presente: z
    .strictObject({
      ativo: z.boolean().default(false),
      preco_cents: z.number().int().min(100).max(1_000_000).default(1700),
    })
    .optional(),
  /**
   * O QUIZ DA SINASTRIA ("Vocês combinam?", `lib/area-do-cliente/sinastria.ts`, migration 0942): vendido direto na
   * página, sem WhatsApp. `pixel_id`: o conjunto de dados da Meta só desta página, para as vendas dela não se
   * misturarem às do atendimento.
   */
  sinastria_quiz: z
    .strictObject({
      ativo: z.boolean().default(false),
      preco_cents: z.number().int().min(100).max(1_000_000).default(3700),
      pixel_id: z.string().regex(/^\d{8,20}$/).optional(),
      /** Preço para quem abre a página fora do Brasil (`moeda-do-visitante.ts`). Sem ele, só reais. */
      precos_internacionais: z.array(precoInternacionalSchema).max(MOEDAS_INTERNACIONAIS.length).optional(),
      /** Vídeos da guia (`midia.ts`, 0946): no meio do quiz (o mecanismo) e na prévia (a oferta). */
      video_meio: caminhoDaMidiaSchema.optional(),
      video_previa: caminhoDaMidiaSchema.optional(),
    })
    .optional(),
  /**
   * Os QUIZZES de uma pessoa (`lib/area-do-cliente/quizzes.ts`, migration 0943), vendidos na página como a
   * sinastria, cada um com o seu preço e o seu conjunto de dados da Meta.
   */
  quiz_prosperidade: z
    .strictObject({
      ativo: z.boolean().default(false),
      preco_cents: z.number().int().min(100).max(1_000_000).default(2700),
      pixel_id: z.string().regex(/^\d{8,20}$/).optional(),
      /** Preço para quem abre a página fora do Brasil (`moeda-do-visitante.ts`). Sem ele, só reais. */
      precos_internacionais: z.array(precoInternacionalSchema).max(MOEDAS_INTERNACIONAIS.length).optional(),
      /** Vídeos da guia (`midia.ts`, 0946): no meio do quiz (o mecanismo) e na prévia (a oferta). */
      video_meio: caminhoDaMidiaSchema.optional(),
      video_previa: caminhoDaMidiaSchema.optional(),
    })
    .optional(),
  quiz_caminhos: z
    .strictObject({
      ativo: z.boolean().default(false),
      preco_cents: z.number().int().min(100).max(1_000_000).default(1900),
      pixel_id: z.string().regex(/^\d{8,20}$/).optional(),
      /** Preço para quem abre a página fora do Brasil (`moeda-do-visitante.ts`). Sem ele, só reais. */
      precos_internacionais: z.array(precoInternacionalSchema).max(MOEDAS_INTERNACIONAIS.length).optional(),
      /** Vídeos da guia (`midia.ts`, 0946): no meio do quiz (o mecanismo) e na prévia (a oferta). */
      video_meio: caminhoDaMidiaSchema.optional(),
      video_previa: caminhoDaMidiaSchema.optional(),
    })
    .optional(),
  /** O Retrato do Par (`lib/area-do-cliente/retrato-do-par.ts`, migration 0945): Vênus + Descendente. */
  quiz_par: z
    .strictObject({
      ativo: z.boolean().default(false),
      preco_cents: z.number().int().min(100).max(1_000_000).default(2700),
      pixel_id: z.string().regex(/^\d{8,20}$/).optional(),
      /** Preço para quem abre a página fora do Brasil (`moeda-do-visitante.ts`). Sem ele, só reais. */
      precos_internacionais: z.array(precoInternacionalSchema).max(MOEDAS_INTERNACIONAIS.length).optional(),
      /** Vídeos da guia (`midia.ts`, 0946): no meio do quiz (o mecanismo) e na prévia (a oferta). */
      video_meio: caminhoDaMidiaSchema.optional(),
      video_previa: caminhoDaMidiaSchema.optional(),
    })
    .optional(),
  /** O Código da Sombra (`quizzes.ts`, migration 0961): a Sombra dele e o nível dela na escala dos 200. */
  quiz_sombra: z
    .strictObject({
      ativo: z.boolean().default(false),
      preco_cents: z.number().int().min(100).max(1_000_000).default(2700),
      pixel_id: z.string().regex(/^\d{8,20}$/).optional(),
      /** Preço para quem abre a página fora do Brasil (`moeda-do-visitante.ts`). Sem ele, só reais. */
      precos_internacionais: z.array(precoInternacionalSchema).max(MOEDAS_INTERNACIONAIS.length).optional(),
      /** Vídeos da guia (`midia.ts`, 0946): no meio do quiz (o mecanismo) e na prévia (a oferta). */
      video_meio: caminhoDaMidiaSchema.optional(),
      video_previa: caminhoDaMidiaSchema.optional(),
    })
    .optional(),
  /**
   * A GUIA dos quizzes (a personagem que conduz): nome e foto (caminho no bucket `area-midia`, 0946). A foto aparece
   * no topo do quiz, nas frases entre capítulos e na tela de cálculo — como nos funis de quiz que escalam.
   */
  guia: z
    .strictObject({
      nome: z.string().trim().max(40).optional(),
      foto: caminhoDaMidiaSchema.optional(),
    })
    .optional(),
  /**
   * DEPOIMENTOS de clientes, mostrados abaixo da oferta dos quizzes (como nos funis que escalam). Só de clientes
   * reais e com autorização — a tela não inventa nenhum. `quiz` limita o depoimento a um quiz; sem ele, vale para
   * todos. `video` é um caminho no bucket `area-midia` (0946).
   */
  depoimentos: z
    .array(
      z.strictObject({
        nome: z.string().trim().min(1).max(40),
        texto: z.string().trim().min(1).max(400),
        cidade: z.string().trim().max(40).optional(),
        quiz: z.enum(["sinastria", "prosperidade", "caminhos", "par", "sombra"]).optional(),
        video: caminhoDaMidiaSchema.optional(),
        /** O áudio que a cliente gravou, publicado pela aba Depoimentos (`lib/area-do-cliente/depoimentos.ts`). */
        audio: caminhoDoAudioDaAreaSchema.optional(),
        /** A história do "Aconteceu?" (`area_relatos`, 0987) de onde veio o texto. */
        relato: z.string().uuid().optional(),
      }),
    )
    .max(12)
    .optional(),
  /** O Ano Pessoal: a leitura do ano, oferecida na janela do aniversário. */
  ano_pessoal: z
    .strictObject({
      ativo: z.boolean().default(false),
      preco_cents: z.number().int().min(100).max(1_000_000).default(4700),
    })
    .optional(),
  /**
   * A Mesa de leituras (`lib/area-do-cliente/leituras.ts`): leitura automática paga na área. A primeira de
   * cada modalidade sai por `preco_primeira_cents`; as seguintes por `preco_cents`. `limite_por_dia` conta as
   * pagas no dia. Desligada por padrão.
   */
  leituras: z
    .strictObject({
      ativo: z.boolean().default(false),
      preco_primeira_cents: z.number().int().min(100).max(1_000_000).default(500),
      preco_cents: z.number().int().min(100).max(1_000_000).default(1490),
      limite_por_dia: z.number().int().min(1).max(20).default(3),
      /**
       * A pergunta grátis da semana: uma leitura da Mesa por pessoa por semana (segunda a domingo, no fuso da
       * empresa), sem pagar. Pedido dos comentários das lojas: app com conteúdo grátis frequente tem nota 4,5.
       */
      gratis_semanal: z.boolean().default(false),
      /** Narrar a leitura pela voz do próprio servidor (`VOZ_PROPRIA_*` no `.env`). */
      narrar: z.boolean().default(false),
      /** Com que voz: `rapida` (Kokoro, na hora) ou `humana` (Chatterbox, em fila, alguns minutos). */
      narrar_com: z.enum(["rapida", "humana"]).default("rapida"),
      /** A voz humana: uma voz clonada no servidor (`clone_…`); vazia = a voz padrão do serviço. */
      voz_humana: z.string().trim().max(80).regex(/^(clone_[A-Za-z0-9]+)?$/).optional(),
    })
    .optional(),
  /**
   * A leitura da mão pela foto (`lib/area-do-cliente/mao.ts`): a linha do coração de graça, o resto pago.
   * Sem este bloco ela segue a Mesa de leituras (`configDaMao`).
   */
  mao: z
    .strictObject({
      ativo: z.boolean().optional(),
      preco_cents: z.number().int().min(100).max(1_000_000).optional(),
      /** Os adicionais do checkout (migration 1004): o preço de cada um; `null` tira da venda; ausente = o padrão. */
      adicionais: z
        .strictObject({
          duas_maos: z.number().int().min(100).max(100_000).nullable().optional(),
          pergunta: z.number().int().min(100).max(100_000).nullable().optional(),
        })
        .optional(),
    })
    .optional(),
  /**
   * A interpretação de sonhos (`lib/area-do-cliente/sonho.ts`): o primeiro símbolo de graça, o resto pago.
   * Desligada até a empresa ligar no painel (`configDoSonho`).
   */
  sonho: z
    .strictObject({
      ativo: z.boolean().optional(),
      preco_cents: z.number().int().min(100).max(1_000_000).optional(),
    })
    .optional(),
  /**
   * A leitura do mapa astral (`lib/area-do-cliente/leitura-do-mapa.ts`): o Sol de graça, o resto pago.
   * Desligada até a empresa ligar no painel (`configDaLeituraDoMapa`).
   */
  leitura_do_mapa: z
    .strictObject({
      ativo: z.boolean().optional(),
      preco_cents: z.number().int().min(100).max(1_000_000).optional(),
    })
    .optional(),
  /**
   * Os créditos (`lib/area-do-cliente/creditos.ts`): uma carteira para tudo na área. A pessoa compra um dos
   * `pacotes` e paga as leituras com créditos; o Círculo dá `circulo_mensal` créditos a cada mês pago.
   * Desligados por padrão.
   */
  creditos: z
    .strictObject({
      ativo: z.boolean().default(false),
      pacotes: z
        .array(
          z.strictObject({
            creditos: z.number().int().min(1).max(10_000),
            preco_cents: z.number().int().min(100).max(1_000_000),
          }),
        )
        .min(1)
        .max(4)
        .default([
          { creditos: 30, preco_cents: 3000 },
          { creditos: 70, preco_cents: 6000 },
          { creditos: 130, preco_cents: 10000 },
        ]),
      circulo_mensal: z.number().int().min(0).max(1000).default(30),
    })
    .optional(),
  /**
   * As recompensas em créditos (`lib/area-do-cliente/recompensas.ts`, migration 0988): por ativar o aviso diário (uma vez)
   * e a cada 7 dias seguidos revelando a carta do dia. 0 = desligada. Só valem com os créditos ligados.
   */
  recompensas: z
    .strictObject({
      aviso: z.number().int().min(0).max(1000).default(0),
      sete_dias: z.number().int().min(0).max(1000).default(0),
    })
    .optional(),
  /**
   * O PERFIL de cada guia do Catálogo, por número (id da conexão): a especialidade e uma frase sobre ela
   * (`lib/area-do-cliente/guias.ts`). O NOME não mora aqui: é o do perfil do WhatsApp do número (Conexões › Perfil do
   * WhatsApp), o mesmo com que a guia se apresenta na conversa (`lib/channels/identidade-do-numero.ts`) — duas fontes
   * para o nome fariam a vitrine dizer um e a conversa outro. É o começo do marketplace de guias.
   */
  perfis_das_guias: z
    .record(
      z.string().uuid(),
      z.strictObject({
        especialidade: z.string().trim().max(40).optional(),
        frase: z.string().trim().max(140).optional(),
      }),
    )
    .optional(),
  /**
   * A indicação (`lib/area-do-cliente/indicacao.ts`, migration 0975): a cliente ganha `creditos` na carteira quando a
   * amiga que chegou pelo link dela paga a primeira vez. Precisa dos créditos ligados. Desligada por padrão.
   */
  indicacao: z
    .strictObject({
      ativo: z.boolean().default(false),
      creditos: z.number().int().min(1).max(1000).default(30),
    })
    .optional(),
  /**
   * O aviso diário no celular (`lib/area-do-cliente/avisos.ts`): quem instalar a área e permitir recebe UM
   * aviso por dia, na hora em que ela costuma vir (`horaDela`); `hora` vale para quem ainda não tem visitas. Nunca
   * das 22h às 8h. Desligado por padrão.
   */
  avisos: z
    .strictObject({
      ativo: z.boolean().default(false),
      hora: z.number().int().min(6).max(21).default(8),
    })
    .optional(),
  /**
   * As SIMPATIAS (`lib/area-do-cliente/simpatias.ts`, migration 0941): o passo a passo de cada uma, para fazer em
   * casa, e o serviço "o templo faz por mim", pago à parte por `preco_feita_cents`. `so_assinantes`: com o Círculo
   * ligado, o passo a passo é de quem está no Círculo; os outros veem o título e o convite. Desligado por padrão.
   */
  simpatias: z
    .strictObject({
      ativo: z.boolean().default(false),
      preco_feita_cents: z.number().int().min(100).max(1_000_000).default(2700),
      so_assinantes: z.boolean().default(true),
    })
    .optional(),
  /**
   * A CONTRIBUIÇÃO VOLUNTÁRIA: valor livre, a partir de `minimo_cents`. Não libera nada nem muda o atendimento —
   * por isso é separada do serviço pago (que tem preço e entrega). Desligada por padrão.
   */
  contribuicao: z
    .strictObject({
      ativo: z.boolean().default(false),
      minimo_cents: z.number().int().min(100).max(100_000).default(500),
    })
    .optional(),
  /**
   * A MEDIÇÃO DE USO pelo PostHog (`app/c/[org]/_analise.tsx`, 20/12/2026): o que ela abre e toca na área, para saber onde
   * para e o que a faz voltar. Sem cookie (memória da página), identificada só pelo id do contato — nunca nome, telefone
   * ou e-mail — e a gravação de sessão com TODO texto e campo mascarado. `chave` é a chave pública do projeto (phc_…).
   * Ausente = nenhum script carrega.
   */
  analise: z
    .strictObject({
      posthog_chave: z
        .string()
        .trim()
        .regex(/^phc_[A-Za-z0-9_-]{20,100}$/, "a chave do projeto PostHog começa com phc_"),
      posthog_host: z.enum(["https://eu.i.posthog.com", "https://us.i.posthog.com"]).default("https://eu.i.posthog.com"),
      gravacao: z.boolean().default(true),
    })
    .optional(),
  /** Cor principal da área, em hex. Vazio = a cor do produto. */
  cor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "cor em hex, ex.: #7c3aed")
    .optional(),
});
export type ConfigDaArea = z.infer<typeof configDaAreaSchema>;

export const CONFIG_PADRAO_DA_AREA: ConfigDaArea = { ativo: false };

/** Lê `settings.area` sem nunca lançar: config ruim = área desligada. */
export function lerConfigDaArea(settings: unknown): ConfigDaArea {
  const bruto = (settings as { area?: unknown } | null)?.area;
  const lido = configDaAreaSchema.safeParse(bruto ?? {});
  return lido.success ? lido.data : CONFIG_PADRAO_DA_AREA;
}

export const COR_PADRAO_DA_AREA = "#8e2a23";
