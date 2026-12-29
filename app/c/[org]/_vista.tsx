/**
 * O DESENHO da área do cliente, separado da busca de dados (`page.tsx`).
 *
 * Recebe tudo pronto — textos traduzidos, datas no fuso, dinheiro formatado — e
 * só desenha. Por isso dá para ver a área inteira com dados de exemplo, sem
 * banco nem sessão: é assim que a tela é provada antes de ir ao ar.
 */
import { CompartilharCarta, type TextosDoCompartilhar } from "./_compartilhar-carta";
import { SequenciaDaCarta, type SequenciaInicial, type TextosDaSequencia } from "./_sequencia";
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { Check, ChevronDown, FileText, Film, Headphones, MessageCircle, Receipt, Sparkles } from "@/components/area/icones";

import { recadoDaEmpresa, type DadosDaArea } from "@/lib/area-do-cliente/dados";
import type { IdiomaDaArea } from "@/lib/i18n/area";
import type { CeuDoNascimento } from "@/lib/area-do-cliente/ceu";
import type { MensagemDoChat } from "@/lib/area-do-cliente/chat";
import type { PassoDoRitual } from "@/lib/area-do-cliente/ritual";
import type { PrimeiraSemana } from "@/lib/area-do-cliente/primeira-semana";
import type { TipoDeSinal } from "@/lib/area-do-cliente/sinais";
import { blocosDoHoje, type BlocoDoHoje, type DestaqueDeHoje } from "@/lib/area-do-cliente/hoje";
import { faseDaLua } from "@/lib/area-do-cliente/lua";
import { PERGUNTAS_DO_FOCO, type Foco } from "@/lib/area-do-cliente/perfil";

import { SeletorDeIdiomaDaArea } from "./_idioma";
import {
  AniversarioDoCliente,
  CartaDoDia,
  DesejoDoCliente,
  DiarioDoCliente,
  EmailDoCliente,
  EntrarNaArea,
  TituloDaSecao,
  VitrineObservada,
  type TextosDaArea,
} from "./_client";
import { AbasDaArea, BotaoIrParaAba, type AbaDaArea } from "./_abas";
import { AnaliseNaArea, type AnaliseDaArea } from "./_analise";
import { CatalogoDeGuias, type TextosDoCatalogo } from "./_catalogo";
import type { GuiaDoCatalogo } from "@/lib/area-do-cliente/guias";
import { SimboloDaArea } from "./_simbolo";
import { ChatDaArea, type TextosDoChat } from "./_chat";
import { CreditosNoTopo, RitualDeHoje, type TextosDoRitual } from "./_ritual";
import { Aconteceu, type TextosDoAconteceu } from "./_aconteceu";
import { AvisoDiario, type TextosDoAviso } from "./_aviso";
import { PrimeiraSemanaNaArea, type TextosDaPrimeiraSemana } from "./_primeira-semana";
import { AppNoCelular, InstalarApp, type TextosDoInstalar } from "./_app-no-celular";
import { CarteiraDeCreditos, type CarteiraInicial, type TextosDaCarteira } from "./_carteira";
import { CirculoDoCliente, OfertaDoCirculoNoPico } from "./_circulo";
import { EntradaDaArea, EntradaDepoisDaCarta, type TextosDaEntrada } from "./_entrada";
import { GrimorioDaArea, type CartaNoGrimorio, type TextosDoGrimorio } from "./_grimorio";
import { LuaDoMes, type TextosDaLuaDoMes } from "./_lua-do-mes";
import { EtapaDeHoje, EtapasDaArea, LinhasDoTempo, type TextosDasEtapas } from "./_etapas";
import { LeituraDaMaoNaArea, type MaoInicial, type TextosDaMao } from "./_mao";
import { SonhosNaArea, type SonhoInicial, type TextosDoSonho } from "./_sonho";
import { ConviteDaManha, ManhaDoCliente, type TextosDaManha } from "./_manha";
import { SinaisDele, type TextosDosSinais } from "./_sinais";
import { VelaDoCliente, type TextosDaVela } from "./_vela";
import type { VelaNaArea } from "@/lib/area-do-cliente/intencao";
import { PlanoSemanalDoCliente, type PlanoSemanalNaArea, type TextosDoPlano } from "./_plano-semanal";
import { MeditacaoDaSemana, type MeditacaoNaArea, type TextosDaMeditacao } from "./_meditacao";
import { LevarAMesa, MesaDeLeituras, type MesaInicial, type TextosDaMesa } from "./_mesa";
import { EVENTO_PERGUNTAR } from "@/lib/area-do-cliente/avisos";
import { EVENTO_ABRIR_CIRCULO } from "@/lib/area-do-cliente/hoje-redesenhado";
import { LuaDeHoje } from "./_lua";
import { AnoPessoalDoCliente, PresenteDoCliente, type TextosDasOfertas } from "./_ofertas";
import { ContribuicaoDoCliente, SimpatiasDoCliente, type PedidoNaArea, type SimpatiaNaArea, type TextosDasSimpatias } from "./_simpatias";
import { CARTAO, CARTAO_NOTURNO, CEU, DETALHE, OURO, PAGINA, SERIF, SOBRETITULO, SOBRETITULO_NOTURNO, TEXTO_SUAVE } from "./_tema";
import { cartaPeloNome, temaDaIlustracao } from "./_ilustracoes";
import type { LeituraDoMapaInicial, TextosDaLeituraDoMapa } from "./_leitura-do-mapa";
import type { LeituraDoQuizNaArea } from "@/lib/area-do-cliente/leitura-do-quiz";
import { LeiturasDoQuiz, type TextosDasLeiturasDoQuiz } from "./_leituras-do-quiz";
import { MapaAstral, type TextosDoMapa } from "./_mapa";
import { MemoriasDaArea } from "./_memorias";
import { MemoriaDaGuiaNaArea, ceuNumaLinha } from "./_memoria";
import type { MemoriaDaGuia } from "@/lib/area-do-cliente/memoria";
import { CartaoDaVitrine, DestaqueDaLoja, LinhaDaVitrine, ProvedorDasCartas, Prateleira } from "./_vitrine";

type Traduzir = (texto: string) => string;

const ICONE_DO_MATERIAL = { documento: FileText, audio: Headphones, video: Film } as const;

/** O brilho verde da marca no alto do céu. */
export function brilho(): CSSProperties {
  return { background: `radial-gradient(120% 70% at 50% -10%, #2f7a628c, transparent 70%)` };
}

export interface VistaDeEntradaProps {
  classeDaFonte: string;
  slug: string;
  cor: string;
  titulo: string;
  t: Traduzir;
  tx: TextosDaArea;
  link?: string;
  whatsapp?: string;
  /** Quem ainda não tem área começa pela descoberta: o primeiro quiz ligado na empresa (a conta nasce na compra). */
  comecar?: string | null;
  /** A instalação tem o app OAuth da área (`AREA_GOOGLE_CLIENT_ID`): mostra "Entrar com Google". */
  google?: boolean;
  /** O retorno do Google falhou (`?google=erro`). */
  googleFalhou?: boolean;
}

/** Quem chega sem sessão: o céu, o nome da empresa e o pedido do e-mail. */
export function VistaDeEntrada({ classeDaFonte, slug, titulo, t, tx, link, whatsapp, comecar, google, googleFalhou }: VistaDeEntradaProps) {
  return (
    <main className={`${classeDaFonte} ${PAGINA}`}>
      <header className={`${CEU} px-5 pb-24 pt-16 text-center`}>
        <div className="pointer-events-none absolute inset-0" style={brilho()} />
        <div className="relative mx-auto max-w-md">
          <div className="flex justify-center">
            <LuaDeHoje quando={new Date()} tamanho={64} />
          </div>
          <h1 className={`${SERIF} mt-5 text-[34px] leading-tight`}>{titulo}</h1>
          <p className={`mt-2 ${SOBRETITULO_NOTURNO}`}>{t("Sua área de cliente")}</p>
        </div>
      </header>
      <div className="relative mx-auto -mt-16 max-w-md px-4 pb-16">
        {link === "vencido" || link === "invalido" ? (
          <p className="mb-4 rounded-3xl border border-[#e7d9b8]/40 bg-[#e7d9b8]/10 px-5 py-4 text-[15px] text-[#f0d79a]" data-testid="area-link-recusado">
            {link === "vencido"
              ? t("Este link de acesso venceu. Entre com o seu e-mail abaixo, ou peça um link novo para a gente.")
              : t("Este link de acesso não vale mais. Entre com o seu e-mail abaixo, ou peça um link novo para a gente.")}
          </p>
        ) : null}
        {/* 16/12/2026: o WhatsApp é o caminho principal — só 83 de 356 pagantes tinham e-mail. O texto pronto faz a agente
            mandar o link na hora (`pediuOLinkDaArea`, lib/area-do-cliente/link-na-conversa.ts). */}
        {whatsapp ? (
          <div className="mb-6 rounded-3xl border border-[#e7d9b8]/25 bg-[#0f231e]/90 p-5 text-center shadow-[0_18px_40px_-24px_rgba(0,0,0,0.9)]">
            <a
              href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(t("Quero entrar na minha área do {nome}").replace("{nome}", titulo))}`}
              className="flex min-h-14 items-center justify-center gap-2 rounded-full px-6 text-[17px] font-semibold text-[#0f231e] transition active:scale-[0.98]"
              style={{ backgroundColor: OURO }}
              data-testid="area-entrar-whatsapp"
            >
              <MessageCircle className="size-5" aria-hidden />
              {t("Entrar pelo WhatsApp")}
            </a>
            <p className="mt-3 text-[15px] leading-snug text-[#c4d3c5]">{t("Você recebe o seu link de entrada na conversa, sem senha.")}</p>
          </div>
        ) : null}
        {whatsapp ? <p className="mb-3 text-center text-[15px] text-[#c4d3c5]">{t("Ou entre com o seu e-mail")}</p> : null}
        <div className="[&>div]:mt-0">
          <EntrarNaArea slug={slug} cor={OURO} tx={tx} google={google} googleFalhou={googleFalhou} />
        </div>
        {comecar ? (
          <a
            href={comecar}
            className="mt-6 block rounded-3xl border border-white/10 bg-white/[0.04] px-5 py-4 text-center transition hover:bg-white/[0.07]"
            data-testid="area-entrada-comecar"
          >
            <span className="block text-[15px] text-[#c4d3c5]">{t("Ainda não tem a sua área?")}</span>
            <span className="mt-1 block text-[16px] font-semibold" style={{ color: OURO }}>
              {t("Comece pela sua descoberta")} →
            </span>
          </a>
        ) : null}
      </div>
    </main>
  );
}

export interface VistaDaAreaProps {
  /** O idioma em que a área está sendo lida (`lib/i18n/area.ts`) — a troca fica no rodapé. */
  idioma: IdiomaDaArea;
  /** As fotos das cartas do baralho (`id → link`) para os cartões da vitrine; ausente = os desenhos. */
  cartas?: Readonly<Record<number, string>>;
  /** A instalação tem o app OAuth da área: o cartão "guarde seu acesso" oferece o Google. */
  google?: boolean;
  classeDaFonte: string;
  slug: string;
  fuso: string;
  /** A tag de idioma das datas (`pt-BR`, `es`…). */
  tag: string;
  cor: string;
  titulo: string;
  boasVindas?: string;
  whatsapp?: string;
  /** "Área oficial de …": a marca, ou razão social com CNPJ. */
  assinatura: string;
  agora: Date;
  t: Traduzir;
  tx: TextosDaArea;
  to: TextosDasOfertas;
  dados: DadosDaArea;
  aniversarioNestaSemana: boolean;
  /** A aba Hoje com hierarquia (`lib/area-do-cliente/hoje.ts`): a frase dela, a lembrança e o destaque único. */
  hojeTela: {
    frase: string;
    lembranca: { pergunta: string; quando: string } | null;
    destaque: DestaqueDeHoje;
    /** O número e a cor do dia (`lib/area-do-cliente/numero-do-dia.ts`), já traduzidos. */
    doDia: { numero: number; rotulo: string; cor: string; hex: string; sentido: string };
  };
  carta: { id: number; nome: string; mensagem: string; foto: string | null } | null;
  anoPessoal: { ano: number; numero: number; preco: string; pago: boolean; texto: string | null } | null;
  circulo: {
    nome: string;
    preco: string;
    ativo: boolean;
    ate: string | null;
    renovarJa: boolean;
    conteudo: { titulo: string; texto: string } | null;
    pergunta: { pergunta: string; resposta: string | null } | null;
  } | null;
  presente: { preco: string; presentes: Array<{ id: string; para: string | null; link: string; usado: boolean }> } | null;
  te: TextosDasEtapas;
  /** A Mesa de leituras; `null` quando a empresa não ligou. */
  mesa: MesaInicial | null;
  tm: TextosDaMesa;
  /** A leitura da mão pela foto; `null` quando a empresa não ligou. */
  mao: MaoInicial | null;
  tmao: TextosDaMao;
  /** A interpretação de sonhos; `null` quando a empresa não ligou. */
  sonho: SonhoInicial | null;
  tsonho: TextosDoSonho;
  /** O Plano da Semana (0953); `null` quando a empresa não ligou. */
  planoSemanal: PlanoSemanalNaArea | null;
  tplano: TextosDoPlano;
  /** O mapa astral completo (`_mapa.tsx`): sempre na prateleira "Só para você", de graça. */
  tmapa: TextosDoMapa;
  /** A leitura paga do mapa (0959); `null` = desligada. */
  leituraDoMapa: LeituraDoMapaInicial | null;
  tleituraDoMapa: TextosDaLeituraDoMapa;
  /** As leituras pagas dos quizzes (entregues aqui dentro) e a que veio aberta pelo link (`?leitura=`). */
  leiturasDeQuiz: LeituraDoQuizNaArea[];
  leituraAberta: string | null;
  tlq: TextosDasLeiturasDoQuiz;
  /** Os créditos (`_carteira.tsx`); `null` = desligados. */
  carteira: CarteiraInicial | null;
  creditosDoCirculo: number | null;
  /** O aviso diário no celular (`_aviso.tsx`); `null` = desligado na empresa. */
  avisos: { hora: number; convidarJa: boolean; premio: number } | null;
  /** Teste do aviso primeiro (`naProvaDoAvisoPrimeiro`): o convite logo abaixo da carta, como próximo passo. */
  avisoPrimeiro?: boolean;
  /** A jornada da primeira semana (`primeira-semana.ts`), só para a metade em teste e nos primeiros dias de visita. */
  primeiraSemana?: PrimeiraSemana | null;
  tps: TextosDaPrimeiraSemana;
  /** O funil do app no celular (`_app-no-celular.tsx`): instalar e o número no ícone. */
  ti: TextosDoInstalar;
  ta: TextosDoAviso;
  /** As simpatias (`_simpatias.tsx`); `null` = desligadas na empresa. Sem o passo a passo para quem não o vê. */
  simpatias: { preco: string; simpatias: SimpatiaNaArea[]; pedidos: PedidoNaArea[] } | null;
  /** A contribuição voluntária; `null` = desligada. */
  contribuicao: { minimoCents: number; minimo: string } | null;
  ts: TextosDasSimpatias;
  /** O Grimório (`_grimorio.tsx`): as cartas que já saíram nas leituras pagas dela. Vazio = não aparece. */
  grimorio: CartaNoGrimorio[];
  tg: TextosDoGrimorio;
  /** O horóscopo do dia do signo solar (`lib/area-do-cliente/horoscopo.ts`); `null` = sem data de nascimento. */
  horoscopo: { signo: string; texto: string } | null;
  /** A sua manhã (`_manha.tsx`): "dela" = tem o plano ou o Círculo; "convite" = a empresa vende o plano; `null` = nada. */
  manha: "dela" | "convite" | null;
  tmanha: TextosDaManha;
  /** Sinais dele (`_sinais.tsx`, 0990): aparece onde a carta do dia está ligada. */
  sinais: boolean;
  tsinais: TextosDosSinais;
  /** Por quem eu peço (`_vela.tsx`, 0957): a vela aberta, as graças marcadas e se ela pode acender (plano ou Círculo). */
  vela: { aberta: VelaNaArea | null; gracas: number; podeAcender: boolean };
  tvela: TextosDaVela;
  /** "Aconteceu?" (0987): a compra a perguntar hoje; `null` = nenhuma. */
  aconteceu: { compraId: string; produto: string } | null;
  tac: TextosDoAconteceu;
  /** Quantas pessoas escreveram hoje — só quando o número diz alguma coisa (`MINIMO_PARA_MOSTRAR_BUSCAS`). */
  buscasHoje: number | null;
  /** Os dias seguidos com a carta (`_sequencia.tsx`). `null` = não deu para ler. */
  sequencia: SequenciaInicial | null;
  /** Créditos a cada 7 dias seguidos (0 = a empresa não dá presente). */
  presenteDaSequencia: number;
  tsq: TextosDaSequencia;
  /** O link da legenda do Status: o pessoal de indicação (vira crédito para ela) ou o endereço da área. */
  linkDoCompartilhar: string;
  tcc: TextosDoCompartilhar;
  /** Os depoimentos publicados (sem quiz), para a loja: quem vai comprar ouve quem já comprou. */
  depoimentos: Array<{ texto: string; nome: string; audio: string | null }>;
  /** A meditação da semana falada (`lib/area-do-cliente/meditacao.ts`); `null` = sem voz no servidor ou fora do português. */
  meditacao: MeditacaoNaArea | null;
  /** O endereço da prática da Travessia (`lib/area-do-cliente/estrela.ts`); `null` = desligada para esta pessoa. */
  travessia: string | null;
  tmd: TextosDaMeditacao;
  /** "Sua lua do mês" (`_lua-do-mes.tsx`); `null` = o mês ainda não tem leitura nem diário. `versao` renova a imagem. */
  luaDoMes: { versao: string } | null;
  tl: TextosDaLuaDoMes;
  /** A entrada com 3 perguntas (`_entrada.tsx`): `feito` = respondida ou pulada. */
  perfil: { feito: boolean; foco: Foco | null };
  /** O Sol e a Lua do nascimento, quando a área sabe a data. */
  ceu: CeuDoNascimento | null;
  tp: TextosDaEntrada;
  tc: TextosDaCarteira;
  /** A guia (`config.guia`, a mesma dos quizzes): a foto dela é a capa do Hoje. Sem foto, a capa é só o céu. */
  guia: { foto: string | null; nome: string | null };
  /** A aba que abre primeiro (do endereço, `?aba=`); sem ela, Hoje. */
  abaInicial?: AbaDaArea;
  /** O chat da área (`_chat.tsx`): a conversa de agora e se dá para escrever (há conversa num número ligado). */
  chat: { inicial: MensagemDoChat[]; podeEscrever: boolean; sugestoes: string[] };
  tch: TextosDoChat;
  /** A aba Catálogo (`_catalogo.tsx`): a guia da área (chat aqui) e as dos números ativos (WhatsApp). */
  catalogo: { guia: { nome: string; foto: string | null } | null; guias: GuiaDoCatalogo[] };
  tcat: TextosDoCatalogo;
  /** O ritual de hoje (`lib/area-do-cliente/ritual.ts`): os passos e quais já foram feitos. */
  ritual: { passos: Array<{ passo: PassoDoRitual; feito: boolean }>; cartaJaRevelada: boolean };
  tr: TextosDoRitual;
  /** O que a guia lembra dela (`lib/area-do-cliente/memoria.ts`); `null` = a leitura falhou e a seção some. */
  memoria?: MemoriaDaGuia | null;
  /** A medição de uso pelo PostHog (`_analise.tsx`); `null` = sem chave configurada, nenhum script carrega. */
  analise?: AnaliseDaArea | null;
  /** O teste do início enxuto (`naProvaDoInicioEnxuto`): o céu numa linha e uma coisa em evidência depois do ritual. */
  inicioEnxuto?: boolean;
  /**
   * O HOJE REDESENHADO (`config.hoje_redesenhado`, estudo de 22/12/2026, itens 8 a 15). Desligado, o Hoje é o de sempre.
   * Ligado: o céu numa linha, a resposta não lida no alto (`respostaNaoLida`) ou a carta antes da linha 1·2·3, a conversa
   * sem "Opcional", as três perguntas depois da carta, o fim com uma frase sobre ela e o laço para amanhã, a primeira
   * semana com "Você entrou" marcado, os sinais em ordem de uso (`ordemDosSinais`) e a manhã fora da prateleira para quem
   * não tem o plano (gerava 3 histórias em 30 dias como convite).
   */
  redesenho?: boolean;
  respostaNaoLida?: { texto: string } | null;
  ordemDosSinais?: readonly TipoDeSinal[];
  /** Hoje redesenhado, item 14 (`ofertaDoCirculoNoPico`): o Círculo oferecido logo depois da carta lida. */
  ofertaDoCirculo?: boolean;
}

/** "tempo de agir…" → "Tempo de agir…": a frase da lua perde o começo ("Lua crescente:") e não pode começar em minúscula. */
function maiuscula(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase("pt-BR") + texto.slice(1);
}

function dinheiro(cents: number, currency: string): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(cents / 100);
}

export function VistaDaArea(p: VistaDaAreaProps) {
  const { slug, fuso, tag, titulo, t, tx, to, dados } = p;
  // A cor de AÇÃO da área é o dourado (`_tema.ts`); a da empresa vive no brilho do céu.
  const cor = OURO;
  const dataCurta = (iso: string, z = fuso) =>
    new Intl.DateTimeFormat(tag, { timeZone: z, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));

  const fase = faseDaLua(p.agora);
  const nomeDaFase =
    fase === "nova" ? t("Lua nova") : fase === "crescente" ? t("Lua crescente") : fase === "cheia" ? t("Lua cheia") : t("Lua minguante");
  const fraseDaLua =
    fase === "nova"
      ? t("Lua nova: tempo de plantar intenções. Escreva no diário o que você quer começar.")
      : fase === "crescente"
        ? t("Lua crescente: tempo de agir e dar o primeiro passo no que você planejou.")
        : fase === "cheia"
          ? t("Lua cheia: tempo de colher e agradecer o que já chegou.")
          : t("Lua minguante: tempo de soltar o que pesa e descansar.");

  const ola = dados.contato.primeiroNome ? `${t("Olá")}, ${dados.contato.primeiroNome}` : t("Olá");
  const vitrine = dados.servicos.filter((s) => !s.ja_comprado);
  const ultimaCompra = dados.compras.find((c) => !c.estornada) ?? null;
  // O recado, não a "última mensagem": a fala mais recente da empresa pode ser a régua de cobrança.
  const recado = recadoDaEmpresa(dados.conversa, p.agora);
  // Quem terminou o trabalho vê um próximo passo; o primeiro da vitrine que ela ainda não tem.
  const proximo = vitrine[0] ? { nome: vitrine[0].nome, descricao: vitrine[0].descricao ?? null } : null;
  const rotulos = { hoje: t("Hoje"), trabalho: t("Você"), conversa: t("Conversa"), explorar: t("Leituras"), catalogo: t("Guias") };
  const ofertaNoPico =
    p.ofertaDoCirculo && p.circulo ? (
      <OfertaDoCirculoNoPico
        titulo={t("Continue com {guia} todo mês").replace("{guia}", p.guia.nome?.trim() || titulo)}
        linha={t("Todo mês, um ritual simples e uma pergunta respondida com uma carta.")}
        preco={`${p.circulo.nome} · ${p.circulo.preco} ${t("por 30 dias")}`}
        botao={t("Conhecer")}
      />
    ) : null;

  /** O topo das abas que não são a Hoje: o mesmo céu, mais baixo, com o nome da aba. */
  const topo = (nome: string) => (
    <header className={`${CEU} px-5 pb-20 pt-9`}>
      <div className="pointer-events-none absolute inset-0" style={brilho()} />
      <div className="relative mx-auto max-w-xl">
        <h1 className={`${SERIF} text-[34px] leading-tight`}>{nome}</h1>
      </div>
    </header>
  );
  const corpo = "relative mx-auto -mt-14 max-w-xl space-y-5 px-4";

  const hoje = (
    <>
      {/* O topo do Hoje é CURTO: o nome dela, a frase do dia e o céu numa linha. O herói é a carta, logo abaixo. */}
      <header className={`${CEU} px-5 pb-24 pt-7 sm:pt-10`}>
        <div className="pointer-events-none absolute inset-0" style={brilho()} />
        {/* A CAPA: a foto da guia à direita, sumindo no céu — quem conversa com ela no WhatsApp reconhece de quem é a área. */}
        {p.guia.foto ? (
          <div className="pointer-events-none absolute inset-y-0 right-0 w-[52%] max-w-[320px] sm:right-[max(0px,calc(50%-18rem))]" data-testid="area-capa-guia">
            {/* fetchPriority: com a carta do dia ainda virada, a capa é o maior elemento da primeira tela (LCP medido); passa à frente da carta, que o React também pré-carrega. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- mídia pública do Storage, sem otimizador */}
            <img
              src={p.guia.foto}
              alt={p.guia.nome ?? titulo}
              fetchPriority="high"
              className="size-full object-cover object-top opacity-60 [mask-image:linear-gradient(to_left,black_20%,transparent_90%),linear-gradient(to_top,transparent,black_35%)] [mask-composite:intersect]"
            />
          </div>
        ) : null}
        <div className="relative mx-auto max-w-xl">
          <div className="flex items-center justify-between gap-3">
            <p className={`${SERIF} flex items-center gap-2 text-xl tracking-wide text-[#f3e4c3]`}><SimboloDaArea className="size-6 shrink-0" />{titulo}</p>
            {/* O saldo à vista no alto, sempre — como nos aplicativos do ramo. */}
            {p.carteira ? <CreditosNoTopo inicial={p.carteira.saldo} rotulo={p.tr.creditos} /> : null}
          </div>
          <p className="mt-5 text-[11px] font-medium uppercase tracking-[0.18em] text-[#c4d3c5]">
            <time dateTime={p.agora.toISOString()}>{new Intl.DateTimeFormat(tag, { timeZone: fuso, weekday: "long", day: "numeric", month: "long" }).format(p.agora)}</time>
          </p>
          <h1 className={`${SERIF} mt-2 text-[40px] leading-[1.1] tracking-tight sm:text-[46px]`} data-testid="area-ola">
            {ola}
          </h1>
          {/* A frase de hoje (o modelo Co-Star): curta, no tema dela, a mesma o dia todo. */}
          <p className={`${SERIF} mt-3 max-w-[24rem] text-[21px] italic leading-snug text-[#efe6d6]`} data-testid="area-frase-do-dia">
            “{p.hojeTela.frase}”
          </p>
          {p.inicioEnxuto || p.redesenho ? (
            // O INÍCIO ENXUTO: número, lua e signo numa linha só, que abre para os três textos. Eram três caixas
            // disputando o topo com a carta, que é o herói.
            <details className="mt-5 min-w-0 rounded-2xl border border-white/10 bg-[#103a30]/70 p-3" data-testid="area-resumo-do-dia">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-[#e7d9b8] [&::-webkit-details-marker]:hidden">
                <span
                  className={`${SERIF} grid size-8 shrink-0 place-items-center rounded-full text-[20px] font-semibold text-[#0d3229]`}
                  style={{ background: p.hojeTela.doDia.hex, boxShadow: `0 0 22px ${p.hojeTela.doDia.hex}66` }}
                  aria-hidden
                >
                  {p.hojeTela.doDia.numero}
                </span>
                <LuaDeHoje quando={p.agora} tamanho={28} />
                <span className="min-w-0 text-[12px] font-semibold leading-snug text-[#efe3c4]">
                  {p.hojeTela.doDia.rotulo}: {p.hojeTela.doDia.numero} · {nomeDaFase}
                  {p.horoscopo ? ` · ${p.horoscopo.signo}` : ""}
                  <ChevronDown className="ml-1 inline size-3.5 align-[-2px] text-[#e7d9b8]" aria-hidden />
                </span>
              </summary>
              <div className="mt-3 space-y-3 border-t border-white/10 pt-3 text-[13px] leading-relaxed text-[#c4d3c5]">
                <p data-testid="area-numero-do-dia">
                  <span className="font-semibold text-[#efe3c4]">{p.hojeTela.doDia.cor}.</span> {p.hojeTela.doDia.sentido}
                </p>
                <p data-testid="area-lua">
                  {maiuscula(fraseDaLua.replace(/^[^:]+:\s*/, ""))}
                  {p.ceu ? (
                    <span className="block text-[#9db5a6]" data-testid="area-ceu">
                      ☉ {p.tp.solEm} {p.ceu.sol} · ☾ {p.tp.luaEm} {p.ceu.lua}
                      {p.ceu.luaOutra ? ` ${p.tp.ou} ${p.ceu.luaOutra}` : ""}
                    </span>
                  ) : null}
                </p>
                {p.horoscopo ? (
                  <p data-testid="area-horoscopo">
                    <span className="font-semibold text-[#efe3c4]">{t("Hoje para")} {p.horoscopo.signo}.</span> {p.horoscopo.texto}{" "}
                    <span className="text-[#9db5a6]">{t("O mesmo para todo mundo do seu signo hoje.")}</span>
                  </p>
                ) : null}
              </div>
            </details>
          ) : (
          /* O número e a cor do dia: conta da numerologia, sem IA, a mesma o dia todo. */
          <div className="mt-5 grid grid-cols-2 items-start gap-3">
          <details className="min-w-0 rounded-2xl border border-white/10 bg-[#103a30]/70 p-3" data-testid="area-numero-do-dia">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-[#e7d9b8] [&::-webkit-details-marker]:hidden">
            <span
              className={`${SERIF} grid size-8 shrink-0 place-items-center rounded-full text-[20px] font-semibold text-[#0d3229]`}
              style={{ background: p.hojeTela.doDia.hex, boxShadow: `0 0 22px ${p.hojeTela.doDia.hex}66` }}
              aria-hidden
            >
              {p.hojeTela.doDia.numero}
            </span>
            <span className="min-w-0 text-[11px] leading-snug text-[#c4d3c5]">
              <span className="block font-semibold text-[#efe3c4]">{p.hojeTela.doDia.rotulo}</span>
              {p.hojeTela.doDia.cor}<ChevronDown className="ml-1 inline size-3.5 align-[-2px] text-[#e7d9b8]" aria-hidden />
            </span>
            </summary>
            <p className="mt-3 border-t border-white/10 pt-3 text-[13px] leading-relaxed text-[#c4d3c5]">{p.hojeTela.doDia.sentido}</p>
          </details>
          <details className="min-w-0 rounded-2xl border border-white/10 bg-[#103a30]/70 p-3" data-testid="area-lua">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-[#e7d9b8] [&::-webkit-details-marker]:hidden">
              <LuaDeHoje quando={p.agora} tamanho={28} />
              <span className="text-[11px] font-semibold leading-snug text-[#efe3c4]">{nomeDaFase}<ChevronDown className="ml-1 inline size-3.5 align-[-2px] text-[#e7d9b8]" aria-hidden /></span>
            </summary>
            <p className="mt-3 border-t border-white/10 pt-3 text-[13px] leading-relaxed text-[#c4d3c5]">
              {maiuscula(fraseDaLua.replace(/^[^:]+:\s*/, ""))}
              {p.ceu ? (
                <span className="block text-[#9db5a6]" data-testid="area-ceu">
                  ☉ {p.tp.solEm} {p.ceu.sol} · ☾ {p.tp.luaEm} {p.ceu.lua}
                  {p.ceu.luaOutra ? ` ${p.tp.ou} ${p.ceu.luaOutra}` : ""}
                </span>
              ) : null}
            </p>
          </details>
          {/* O horóscopo do signo, no topo e fechado como o número e a lua: um cartão inteiro só para ele pesava o Hoje. */}
          {p.horoscopo ? (
            <details className="col-span-2 min-w-0 rounded-2xl border border-white/10 bg-[#103a30]/70 p-3" data-testid="area-horoscopo">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-[#e7d9b8] [&::-webkit-details-marker]:hidden">
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-[#e7d9b8]/15 text-[16px] text-[#e7d9b8]">☉</span>
                <span className="text-[11px] font-semibold leading-snug text-[#efe3c4]">
                  {t("Hoje para")} {p.horoscopo.signo}<ChevronDown className="ml-1 inline size-3.5 align-[-2px] text-[#e7d9b8]" aria-hidden />
                </span>
              </summary>
              <p className="mt-3 border-t border-white/10 pt-3 text-[13px] leading-relaxed text-[#c4d3c5]">
                {p.horoscopo.texto} <span className="text-[#9db5a6]">{t("O mesmo para todo mundo do seu signo hoje.")}</span>
              </p>
            </details>
          ) : null}
          </div>
          )}
        </div>
      </header>

      {/* Com o convite do aviso na tela ("Amanhã tem uma carta nova para você."), o fim do ritual não repete a promessa.
          Por CSS porque só o navegador sabe se o convite aparece (aviso já ligado, "Agora não", iPhone). */}
      <div className="relative mx-auto -mt-16 max-w-xl space-y-5 px-4 [&:has([data-testid=aviso-convite])_[data-testid=area-ritual-amanha]]:hidden">
        {/* Hoje redesenhado: com resposta esperando, a primeira ação é ler. A área já abre na Conversa nesse caso; isto cobre quem volta ao Hoje. */}
        {p.redesenho && p.respostaNaoLida ? (
          <section className={CARTAO_NOTURNO} data-testid="area-resposta-nao-lida">
            <p className={SOBRETITULO_NOTURNO}>{p.tr.respondeu.replace("{guia}", p.guia.nome?.trim() || titulo)}</p>
            <p className={`${SERIF} mt-2 line-clamp-3 whitespace-pre-line text-[19px] leading-snug text-[#f2eadb]`}>{p.respostaNaoLida.texto}</p>
            <BotaoIrParaAba
              aba="conversa"
              className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] font-semibold"
              style={{ background: "#e7d9b8", color: "#0f231e" }}
            >
              <MessageCircle className="size-4" aria-hidden />
              {p.tr.conversar}
            </BotaoIrParaAba>
          </section>
        ) : null}
        {p.hojeTela.destaque === "aniversario" ? (
          <section className={`${CARTAO} text-center`} data-testid="area-feliz-aniversario">
            <p className={SOBRETITULO}>✦ ✦ ✦</p>
            <h2 className={`${SERIF} mt-2 text-[28px]`}>
              {t("Feliz aniversário")}
              {dados.contato.primeiroNome ? `, ${dados.contato.primeiroNome}` : ""}!
            </h2>
            <p className={`mt-2 ${TEXTO_SUAVE}`}>{t("Um ano novo começa para você. Que ele venha leve e cheio de bons encontros.")}</p>
          </section>
        ) : null}

        {/* O pico da jornada: o resultado. Vem antes do ritual, porque é o que ela mais quer contar. */}
        {p.aconteceu ? <Aconteceu slug={slug} compraId={p.aconteceu.compraId} produto={p.aconteceu.produto} cor={cor} ta={p.tac} tx={tx} /> : null}

        {/*
          O TRABALHO QUE ELA PAGOU vem antes do que é grátis. Medido em 15/12/2026: 132 compradoras de trabalho em 30
          dias e só 2 marcaram alguma etapa — o cartão ficava abaixo do ritual, da carta e dos atalhos, longe da dobra.
          Sem trabalho comprado, não ocupa nada.
        */}
        <EtapaDeHoje proximo={proximo} />

        {/* O RITUAL DE HOJE: 1 carta · 2 diário · 3 conversa, um cartão por vez (`_ritual.tsx`). */}
        <RitualDeHoje
          inicial={p.ritual.passos}
          nomeDaGuia={p.guia.nome?.trim() || titulo}
          tr={p.tr}
          redesenho={p.redesenho ? { fimSobreEla: p.carta ? p.tr.fimCarta.replace("{carta}", p.carta.nome) : null } : undefined}
          carta={
            p.carta ? (
              <CartaDoDia
                slug={slug}
                cor={cor}
                tx={tx}
                cartaId={p.carta.id}
                nome={p.carta.nome}
                mensagem={p.carta.mensagem}
                foto={p.carta.foto}
                jaRevelada={p.ritual.cartaJaRevelada}
                ponte={
                  p.mesa
                    ? {
                        texto: t("Perguntar às cartas sobre isso"),
                        pergunta: p.perfil.foco
                          ? t("O que {carta} quer me dizer sobre {tema}?").replace("{carta}", p.carta.nome).replace("{tema}", p.tp.focos[p.perfil.foco].tema)
                          : t("O que {carta} quer me dizer hoje?").replace("{carta}", p.carta.nome),
                      }
                    : null
                }
              />
            ) : null
          }
          diario={
            <DiarioDoCliente
              slug={slug}
              cor={cor}
              tx={tx}
              entradas={dados.diario.map((d) => ({ id: d.id, texto: d.texto, quando: dataCurta(d.quando) }))}
            />
          }
        />

        {/* O pico é a carta lida: a oferta espera por ela, como as perguntas da entrada. Sem carta do dia, não há pico. */}
        {ofertaNoPico && p.carta ? p.ritual.cartaJaRevelada ? ofertaNoPico : <EntradaDepoisDaCarta>{ofertaNoPico}</EntradaDepoisDaCarta> : null}

        {p.avisos && p.avisoPrimeiro ? (
          <AvisoDiario slug={slug} ta={p.ta} hora={p.avisos.hora} convidarJa={p.avisos.convidarJa} premio={p.avisos.premio} destaque ti={p.ti} />
        ) : null}

        {p.primeiraSemana ? <PrimeiraSemanaNaArea s={p.primeiraSemana} guia={p.guia.nome?.trim() || titulo} tx={p.tps} entradaMarcada={p.redesenho} /> : null}

        {/* Na primeira semana a jornada já conta os dias: a sequência volta no último dia dela (é quando o presente de 7 pode sair). */}
        {p.sequencia && p.carta && !(p.primeiraSemana && p.primeiraSemana.dia < p.primeiraSemana.total) ? (
          <SequenciaDaCarta inicial={p.sequencia} presente={p.presenteDaSequencia} ts={p.tsq} />
        ) : null}
        {p.carta ? <CompartilharCarta slug={slug} cor={cor} jaRevelada={p.ritual.cartaJaRevelada} link={p.linkDoCompartilhar} tc={p.tcc} /> : null}

        {p.buscasHoje ? (
          // Número real, nunca inventado: as conversas de todos os canais com mensagem de alguém hoje. A frase
          // fala em conversas, não em pessoas (22/12/2026): quem escreve por dois números conta duas vezes.
          <p className="text-center text-[13px] text-[#c4d3c5]" data-testid="area-buscas-hoje">
            {t("Hoje, {n} conversas com {guia}.").replace("{n}", new Intl.NumberFormat(tag).format(p.buscasHoje)).replace("{guia}", p.guia.nome?.trim() || titulo)}
          </p>
        ) : null}

        {/* Sem atalhos para Você e Leituras aqui: repetiam a barra de baixo, e caixa que repete a navegação é ruído. */}
        {(() => {
          const blocos: Record<BlocoDoHoje, ReactNode> = {
            // A continuidade: a última palavra da empresa, com o caminho para responder.
            recado:
            recado ? (
              <section className={CARTAO} data-testid="area-ultima-mensagem">
                <p className={SOBRETITULO}>
                  {t("Um recado para você")} · {dataCurta(recado.quando)}
                </p>
                <p className={`${SERIF} mt-3 line-clamp-5 whitespace-pre-line text-[18px] leading-relaxed text-[#f2eadb]`}>
                  {recado.texto}
                </p>
                <p className="mt-2 text-sm font-semibold text-[#e7d9b8]">— {titulo}</p>
                <BotaoIrParaAba
                  aba="conversa"
                  className="mt-4 inline-flex h-11 items-center gap-2 rounded-full px-5 text-[15px] font-semibold text-white"
                  style={{ background: cor, color: "#0f231e" }}
                >
                  <MessageCircle className="size-4" aria-hidden />
                  {t("Responder")}
                </BotaoIrParaAba>
              </section>
            ) : null,
            // Sinais dele: o que a outra pessoa fez hoje, num toque, e o termômetro (0990).
            sinais:
            p.sinais ? <SinaisDele slug={slug} cor={cor} tx={tx} ts={p.tsinais} ordem={p.redesenho ? p.ordemDosSinais : undefined} /> : null,
            // A lembrança (sem culpa): a última pergunta que ela fez às cartas, e o convite a contar como foi.
            lembranca:
            p.hojeTela.destaque === "lembranca" && p.hojeTela.lembranca ? (
              <section className={CARTAO_NOTURNO} data-testid="area-lembranca">
                <p className={SOBRETITULO_NOTURNO}>
                  ✦ {p.hojeTela.lembranca.quando} {t("você perguntou às cartas")}
                </p>
                <p className={`${SERIF} mt-2 text-[22px] leading-snug`}>“{p.hojeTela.lembranca.pergunta}”</p>
                <p className="mt-2 text-[15px] leading-relaxed text-[#d9e2d6]">
                  {t("Como foi desde então? Anote no seu diário, no ritual de hoje, ou leve uma nova pergunta à mesa.")}
                </p>
                <BotaoIrParaAba
                  aba="explorar"
                  className="mt-4 inline-flex h-11 items-center rounded-full px-5 text-[15px] font-semibold"
                  style={{ background: "#e7d9b8", color: "#0f231e" }}
                >
                  {t("Voltar à mesa")}
                </BotaoIrParaAba>
              </section>
            ) : null,
            /*
              SÓ PARA VOCÊ: Mesa, meditação e manhã numa prateleira de cartões em pé, e cada um abre a mesma caixa de antes
              numa gaveta (a Mesa vai direto à aba: a gaveta dela só tinha um botão). Empilhadas, eram três caixas do mesmo peso — o Hoje virava uma parede de cartões iguais.
              Com um item só não há prateleira: a caixa fica inteira, como antes.
            */
            convites:
            (() => {
              const convites = [
                p.travessia
                  ? {
                      chave: "travessia",
                      titulo: t("A Respiração da Estrela"),
                      tema: "estrela" as const,
                      tom: "ouro" as const,
                      selo: t("3 minutos"),
                      caixa: (
                        <section className={CARTAO_NOTURNO} data-testid="area-convite-travessia">
                          <p className={SOBRETITULO_NOTURNO}>{t("Travessia")}</p>
                          <p className={`${SERIF} mt-2 text-[22px] leading-snug`}>{t("Você respira, a luz desenha, e a estrela fica guardada na sua mão.")}</p>
                          <a href={p.travessia} className="mt-4 inline-flex h-11 items-center rounded-full px-5 text-[15px] font-semibold" style={{ background: "#e7d9b8", color: "#0f231e" }}>
                            {t("Abrir a prática")}
                          </a>
                        </section>
                      ),
                    }
                  : null,
                p.mesa && p.hojeTela.destaque === "mesa"
                  ? {
                      chave: "mesa",
                      titulo: p.tm.titulo,
                      tema: "cartas" as const,
                      tom: "ouro" as const,
                      selo: null,
                      caixa: (
                      <section className={CARTAO_NOTURNO} data-testid="area-convite-mesa">
                        <p className={SOBRETITULO_NOTURNO}>{p.tm.titulo}</p>
                        <p className={`${SERIF} mt-2 text-[22px] leading-snug`}>
                          {p.perfil.foco
                            ? `${t("Faça uma pergunta às cartas sobre")} ${p.tp.focos[p.perfil.foco].tema}.`
                            : t("Faça uma pergunta às cartas e veja a leitura na hora.")}
                        </p>
                        <BotaoIrParaAba
                          aba="explorar"
                          className="mt-4 inline-flex h-11 items-center rounded-full px-5 text-[15px] font-semibold"
                          style={{ background: "#e7d9b8", color: "#0f231e" }}
                        >
                          {t("Ir para a mesa")}
                        </BotaoIrParaAba>
                      </section>
                      ),
                    }
                  : null,
                p.meditacao
                  ? {
                      chave: "meditacao",
                      titulo: p.tmd.sobretitulo,
                      tema: "lua" as const,
                      tom: "azul" as const,
                      selo: p.tmd.minutos.replace("{n}", String(p.meditacao.minutos)),
                      caixa: <MeditacaoDaSemana m={p.meditacao} tx={p.tmd} />,
                    }
                  : null,
                // Hoje redesenhado: o convite da manhã sai da prateleira (3 histórias em 30 dias); quem tem o plano segue vendo a dela.
                p.manha && !(p.redesenho && p.manha === "convite")
                  ? {
                      chave: "manha",
                      titulo: p.tmanha.sobretitulo,
                      tema: "estrela" as const,
                      tom: "rosa" as const,
                      selo: null,
                      caixa: p.manha === "dela" ? <ManhaDoCliente slug={slug} cor={cor} tx={tx} tm={p.tmanha} /> : p.manha === "convite" ? <ConviteDaManha cor={cor} tm={p.tmanha} /> : null,
                    }
                  : null,
              ].filter((c) => c !== null);
              if (convites.length < 2) return convites.map((c) => <Fragment key={c.chave}>{c.caixa}</Fragment>);
              return (
                <Prateleira titulo={t("Só para você")} testId="area-hoje-para-voce">
                  {convites.map((c) => (
                    <CartaoDaVitrine key={c.chave} formato="poster" icone="brilho" titulo={c.titulo} tema={c.tema} tom={c.tom} sobretitulo={c.selo} testId={`area-hoje-cartao-${c.chave}`} irPara={c.chave === "mesa" ? "explorar" : undefined}>
                      {c.chave === "mesa" ? null : c.caixa}
                    </CartaoDaVitrine>
                  ))}
                </Prateleira>
              );
            })(),
            // Por quem eu peço: a vela de 7 dias com uma intenção, e as graças que ela marcou (0957).
            vela:
            <VelaDoCliente slug={slug} cor={cor} tx={tx} tv={p.tvela} vela={p.vela.aberta} gracas={p.vela.gracas} podeAcender={p.vela.podeAcender} />,
          };
          if (!p.inicioEnxuto) {
            return (
              <>
                {blocos.lembranca}
                {blocos.convites}
                {blocos.sinais}
                {blocos.vela}
                {blocos.recado}
              </>
            );
          }
          // O INÍCIO ENXUTO: uma coisa em evidência; o resto, recolhido, a um toque.
          const { principal, mais } = blocosDoHoje({
            recado: Boolean(recado),
            sinais: Boolean(p.sinais),
            lembranca: p.hojeTela.destaque === "lembranca" && Boolean(p.hojeTela.lembranca),
            convites: Boolean(p.travessia || (p.mesa && p.hojeTela.destaque === "mesa") || p.meditacao || (p.manha && !(p.redesenho && p.manha === "convite"))),
            vela: true,
          });
          return (
            <>
              {principal ? blocos[principal] : null}
              {mais.length > 0 ? (
                <details className="group" data-testid="area-mais-para-hoje">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-3 text-[15px] font-semibold text-[#efe3c4] focus-visible:outline-2 focus-visible:outline-[#e7d9b8] [&::-webkit-details-marker]:hidden">
                    {t("Mais para hoje")}
                    <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="mt-5 space-y-5">
                    {mais.map((b) => (
                      <Fragment key={b}>{blocos[b]}</Fragment>
                    ))}
                  </div>
                </details>
              ) : null}
            </>
          );
        })()}

        {/* O aviso diário no celular, depois de tudo (o diário foi para o ritual). */}
        {p.avisos && !p.avisoPrimeiro ? <AvisoDiario slug={slug} ta={p.ta} hora={p.avisos.hora} convidarJa={p.avisos.convidarJa} premio={p.avisos.premio} ti={p.ti} /> : null}
      </div>
    </>
  );

  const trabalho = (
    <>
      {topo(rotulos.trabalho)}
      <div className={corpo}>
        {/* O app no celular: abre com um toque e, no iPhone, é o que permite o aviso. Some depois de instalado. */}
        <InstalarApp slug={slug} ti={p.ti} />
        <LeiturasDoQuiz slug={slug} leituras={p.leiturasDeQuiz.map((l) => ({ ...l, quandoCurto: dataCurta(l.quando) }))} aberta={p.leituraAberta} tx={p.tlq} />
        <MemoriasDaArea entradas={dados.diario} tag={tag} fuso={fuso} titulo={t("Suas memórias")} recentes={t("Reflexões recentes")} vazio={t("As suas reflexões ficam aqui. Comece pelo diário no ritual de hoje.")} />
        {p.grimorio.length > 0 ? <GrimorioDaArea cartas={p.grimorio} tg={p.tg} /> : null}
        {ultimaCompra ? (
          <section className={CARTAO} data-testid="area-compra-confirmada">
            <div className="flex items-start gap-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#1e3a2c] text-[#8fd6a8] ring-4 ring-[#1e3a2c]/50">
                <Check className="size-5" strokeWidth={2.5} aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#8fd6a8]">{t("Sua compra está confirmada")}</p>
                <p className={`${SERIF} mt-1 text-[24px] leading-tight`}>{ultimaCompra.produto ?? t("Compra")}</p>
                <p className={`mt-1 ${DETALHE} text-sm`}>
                  {dinheiro(ultimaCompra.valor_cents, ultimaCompra.currency)} · {dataCurta(ultimaCompra.quando)}
                </p>
              </div>
            </div>
            <p className={`mt-4 ${TEXTO_SUAVE}`}>
              {t("Tudo o que a gente te enviou fica guardado aqui. Se tiver qualquer dúvida, escreva para a gente logo abaixo.")}
            </p>
            <a
              href={`/c/${slug}/recibo/${ultimaCompra.id}`}
              className="mt-4 inline-flex items-center gap-2 text-sm font-semibold underline decoration-2 underline-offset-4"
              style={{ color: cor }}
            >
              <Receipt className="size-4" aria-hidden />
              {t("Ver recibo")}
            </a>
          </section>
        ) : null}

        <LinhasDoTempo />

        {dados.leitura.length > 0 ? (
          <section className={CARTAO} data-testid="area-leitura">
            <TituloDaSecao titulo={t("Sua leitura")} />
            <div className="mt-4 space-y-5">
              {dados.leitura.map((grupo) => (
                <div key={grupo.dia}>
                  <p className={DETALHE}>{dataCurta(`${grupo.dia}T12:00:00Z`, "UTC")}</p>
                  <div className="mt-2 grid grid-cols-3 gap-3">
                    {grupo.itens.map((i) => (
                      // eslint-disable-next-line @next/next/no-img-element -- URL assinada do Storage, sem otimizador
                      <img
                        key={i.id}
                        src={i.url}
                        alt={t("Carta da sua leitura")}
                        className="aspect-[3/5] w-full rounded-2xl object-cover shadow-[0_10px_24px_-12px_rgba(11,46,38,0.6)] ring-1 ring-[#e7d9b8]/30"
                        loading="lazy"
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {dados.materiais.length > 0 ? (
          <section className={CARTAO} data-testid="area-materiais">
            <TituloDaSecao titulo={t("Seus materiais")} />
            <ul className="mt-3 divide-y divide-white/10">
              {dados.materiais.map((m) => {
                const Icone = ICONE_DO_MATERIAL[m.tipo];
                return (
                  <li key={m.id} className="flex items-center justify-between gap-3 py-3.5">
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-white/[0.06] text-[#e7d9b8]">
                        <Icone className="size-5" aria-hidden />
                      </span>
                      <span className="min-w-0">
                        <span className="block line-clamp-2 text-[15px] font-semibold leading-snug">
                          {m.nome ?? (m.tipo === "documento" ? t("Material em PDF") : m.tipo === "audio" ? t("Áudio") : t("Vídeo"))}
                        </span>
                        <span className={DETALHE}>{dataCurta(m.quando)}</span>
                      </span>
                    </span>
                    <a href={`/c/${slug}/material/${m.id}`} className="shrink-0 rounded-full px-4 py-2 text-sm font-semibold text-white" style={{ background: cor, color: "#0f231e" }}>
                      {t("Abrir")}
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {dados.compras.length > 1 ? (
          <section className={CARTAO} data-testid="area-compras">
            <TituloDaSecao titulo={t("Suas compras")} />
            <ul className="mt-3 divide-y divide-white/10">
              {dados.compras.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-3.5 text-[15px]">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{c.produto ?? t("Compra")}</span>
                    <span className={DETALHE}>{dataCurta(c.quando)}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-semibold">{dinheiro(c.valor_cents, c.currency)}</span>
                    {c.estornada ? (
                      <span className="text-xs text-[#f0b070]">{t("devolvido")}</span>
                    ) : (
                      <a href={`/c/${slug}/recibo/${c.id}`} className="text-xs font-semibold underline underline-offset-2" style={{ color: cor }}>
                        {t("recibo")}
                      </a>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* O que a guia lembra dela, com o esquecer: depois do que é dela, antes do pedido de e-mail. */}
        {p.memoria ? (
          <MemoriaDaGuiaNaArea
            slug={slug}
            m={p.memoria}
            guia={p.guia.nome?.trim() || titulo}
            ceu={ceuNumaLinha(p.ceu, p.tp)}
            foco={p.perfil.foco ? p.tp.focos[p.perfil.foco].tema : null}
            t={t}
            tx={tx}
            tag={tag}
            fuso={fuso}
          />
        ) : null}

        {/* Um pedido só por visita: guardar o acesso. Discreto, depois do que é dela. */}
        {!dados.contato.email ? <EmailDoCliente slug={slug} cor={cor} tx={tx} google={p.google} /> : null}
      </div>
    </>
  );

  const catalogo = (
    <>
      {topo(t("Guias"))}
      <div className={corpo}>
        <CatalogoDeGuias guia={p.catalogo.guia} guias={p.catalogo.guias} cor={cor} tc={p.tcat} />
        {vitrine.length > 0 ? (
          // A loja mora em Leituras; aqui, uma porta para ela — o Catálogo não fica só com a guia.
          <BotaoIrParaAba
            aba="explorar"
            className="mt-7 flex w-full items-center justify-between gap-4 rounded-[20px] border border-white/[0.08] bg-[#113d33] p-5 text-left"
          >
            <span>
              <span className={SOBRETITULO}>{t("Trabalhos e leituras")}</span>
              <span className="mt-2 block space-y-1 text-[15px] leading-snug text-[#f6f0e4]">
                {vitrine.slice(0, 3).map((sv) => (
                  <span key={sv.nome} className="block">{sv.nome}</span>
                ))}
              </span>
            </span>
            <span aria-hidden className="text-2xl text-[#e7d9b8]">→</span>
          </BotaoIrParaAba>
        ) : null}
      </div>
    </>
  );

  // O chat ocupa a TELA INTEIRA, como no WhatsApp (ele mesmo é `fixed`): sem céu de título e sem a barra de abas.
  const conversa = (
    <>
      <div>
        {/* A conversa É o chat — a mesma conversa, e a resposta chega aqui. */}
        <ChatDaArea
          slug={slug}
          inicial={p.chat.inicial}
          podeEscrever={p.chat.podeEscrever}
          guia={p.guia}
          empresa={titulo}
          idioma={tag}
          fuso={fuso}
          tc={p.tch}
          sugestoes={p.chat.sugestoes}
          aviso={p.avisos ? { ta: p.ta, hora: p.avisos.hora, ti: p.ti } : null}
          guardarAcesso={dados.contato.email ? null : { tx, cor, google: p.google === true }}
        />
      </div>
    </>
  );

  // O EXPLORAR É VITRINE (`_vitrine.tsx`): prateleiras de cartões, e o conteúdo e o pagamento só na gaveta, depois
  // do toque. Era uma coluna de onze blocos e cinco mil pixels, com "Pagar com Pix" aparecendo antes do desejo.
  const temCaminho = p.grimorio.length > 0 || p.luaDoMes !== null;
  // O mapa astral está sempre ali: a prateleira "Só para você" sempre aparece.
  const temSoParaVoce = true;
  // A LOJA (antes "Explorar"): o desenho das lojas de streaming — um destaque grande no alto e prateleiras de
  // cartões em pé que deslizam. O destaque é o trabalho marcado "para você" (ou o primeiro), e sai da prateleira.
  const destaqueDaLoja = vitrine.find((sv) => sv.destaque) ?? vitrine[0] ?? null;
  const outrosTrabalhos = vitrine.filter((sv) => sv.id !== destaqueDaLoja?.id);
  const gavetaDoServico = (sv: (typeof vitrine)[number]) => (
      <article data-servico-id={sv.id} className="rounded-3xl border border-[#e7d9b8]/20 bg-[#113d33] p-6">
        <h3 className={`${SERIF} text-2xl leading-snug`}>{sv.nome}</h3>
        {sv.descricao ? <p className={`mt-2 ${TEXTO_SUAVE}`}>{sv.descricao}</p> : null}
        {sv.recebe ? (
          <p className="mt-3 text-sm text-[#c4d3c5]">
            <span className="font-semibold text-[#f2eadb]">{t("Você recebe:")}</span> {sv.recebe}
          </p>
        ) : null}
        <div className="mt-5 flex items-center justify-between gap-3">
          <span className={`${SERIF} text-[28px]`}>{dinheiro(sv.preco_cents, sv.currency)}</span>
          <a
            href={`/c/${slug}/comprar/${sv.id}`}
            className="inline-flex h-12 items-center rounded-full px-6 text-[15px] font-semibold"
            style={{ background: cor, color: "#0f231e" }}
            data-testid="area-comprar"
          >
            {t("Quero este")}
          </a>
        </div>
        {/* Compra direta é o caminho principal; a conversa fica à mão, no chat da área, para quem quiser tirar dúvida antes. */}
        <p className={`mt-4 ${TEXTO_SUAVE}`}>
          {t("Prefere tirar uma dúvida antes?")}{" "}
          <BotaoIrParaAba aba="conversa" className="font-semibold underline underline-offset-4" style={{ color: cor }}>
            {t("Fale com a gente no chat")}
          </BotaoIrParaAba>
        </p>
      </article>
  );
  const explorar = (
    <>
      {topo(rotulos.explorar)}
      <div className={`${corpo} [&>*+*]:!mt-8`}>

        {p.mesa || p.mao || p.sonho ? (
          <Prateleira titulo={t("Explorar leituras")} testId="area-prateleira-leituras">
            {p.mesa ? <CartaoDaVitrine icone="brilho" tema="cartas" tom="ouro" titulo={p.tm.titulo} abreCom={EVENTO_PERGUNTAR}>
              <MesaDeLeituras slug={slug} cor={cor} tx={tx} tm={p.tm} inicial={p.mesa} sugestoes={p.perfil.foco ? PERGUNTAS_DO_FOCO[p.perfil.foco].map((q) => t(q)) : []} tag={tag} />
            </CartaoDaVitrine> : null}
            {p.mao ? <CartaoDaVitrine icone="mao-com-coracao" tema="estrela" tom="rosa" titulo={p.tmao.titulo} linha={p.tmao.chamada}>
              <LeituraDaMaoNaArea slug={slug} cor={cor} tx={tx} tm={p.tmao} inicial={p.mao} />
            </CartaoDaVitrine> : null}
            {p.sonho ? <CartaoDaVitrine icone="lua" tema="lua" tom="azul" titulo={p.tsonho.titulo}>
              <SonhosNaArea slug={slug} cor={cor} tx={tx} ts={p.tsonho} inicial={p.sonho} />
            </CartaoDaVitrine> : null}
          </Prateleira>
        ) : null}

        {vitrine.length > 0 ? (
          <VitrineObservada slug={slug}>
            <div data-testid="area-vitrine" className="space-y-8">
              {p.depoimentos.length > 0 ? (
                <section aria-label={t("Quem já passou por aqui")} data-testid="area-depoimentos-da-loja">
                  <p className={SOBRETITULO}>{t("Quem já passou por aqui")}</p>
                  <div className="mt-3 space-y-3">
                    {p.depoimentos.map((d, i) => (
                      <figure key={i} className="rounded-3xl border border-[#e7d9b8]/20 bg-[#113d33] p-5">
                        <blockquote className={`${SERIF} text-[18px] leading-snug text-[#f2eadb]`}>“{d.texto}”</blockquote>
                        {d.audio ? <audio controls preload="none" src={d.audio} className="mt-3 w-full" /> : null}
                        <figcaption className={`mt-2 ${DETALHE}`}>— {d.nome}</figcaption>
                      </figure>
                    ))}
                  </div>
                </section>
              ) : null}
              {destaqueDaLoja ? (
                <DestaqueDaLoja
                  sobretitulo={destaqueDaLoja.destaque ? t("Para você") : t("Em destaque")}
                  titulo={destaqueDaLoja.nome}
                  linha={destaqueDaLoja.descricao}
                  preco={dinheiro(destaqueDaLoja.preco_cents, destaqueDaLoja.currency)}
                  tema={temaDaIlustracao(destaqueDaLoja.nome)}
                  carta={cartaPeloNome(destaqueDaLoja.nome)}
                  comprar={{ href: `/c/${slug}/comprar/${destaqueDaLoja.id}`, rotulo: t("Quero este") }}
                  detalhes={t("Ver detalhes")}
                  prova={destaqueDaLoja.feitos_no_mes ? t("{n} pessoas fizeram este mês").replace("{n}", new Intl.NumberFormat(tag).format(destaqueDaLoja.feitos_no_mes)) : null}
                  testId="area-destaque-da-loja"
                >
                  {gavetaDoServico(destaqueDaLoja)}
                </DestaqueDaLoja>
              ) : null}
              {outrosTrabalhos.length > 0 ? (
                <Prateleira titulo={t("Trabalhos")}>
                  {outrosTrabalhos.map((sv) => (
                    <CartaoDaVitrine
                      key={sv.id}
                      formato="poster"
                      icone="brilho"
                      tema={temaDaIlustracao(sv.nome)}
                      carta={cartaPeloNome(sv.nome)}
                      tom={sv.destaque ? "ouro" : "azul"}
                      sobretitulo={sv.destaque ? t("Para você") : null}
                      titulo={sv.nome}
                      preco={dinheiro(sv.preco_cents, sv.currency)}
                      prova={sv.feitos_no_mes ? t("{n} pessoas fizeram este mês").replace("{n}", new Intl.NumberFormat(tag).format(sv.feitos_no_mes)) : null}
                    >
                      {gavetaDoServico(sv)}
                    </CartaoDaVitrine>
                  ))}
                </Prateleira>
              ) : null}
            </div>
          </VitrineObservada>
        ) : null}

        {p.simpatias && p.simpatias.simpatias.length > 0 ? (
          <Prateleira titulo={t("Simpatias")} testId="area-prateleira-simpatias">
            {p.simpatias.simpatias.map((sp) => (
              <CartaoDaVitrine key={sp.id} formato="poster" icone="chama" tema={temaDaIlustracao(sp.titulo)} carta={cartaPeloNome(sp.titulo)} tom="rosa" titulo={sp.titulo} preco={p.simpatias!.preco} testId="area-cartao-simpatia">
                <SimpatiasDoCliente
                  slug={slug}
                  cor={cor}
                  tx={tx}
                  ts={p.ts}
                  preco={p.simpatias!.preco}
                  simpatias={[sp]}
                  pedidos={p.simpatias!.pedidos.filter((pd) => pd.titulo === sp.titulo)}
                />
              </CartaoDaVitrine>
            ))}
          </Prateleira>
        ) : null}

        {p.carteira ? <CarteiraDeCreditos slug={slug} cor={cor} tx={tx} tc={p.tc} inicial={p.carteira} tag={tag} /> : null}

        {temSoParaVoce ? (
          <Prateleira titulo={t("Só para você")} testId="area-prateleira-so-para-voce">
            <CartaoDaVitrine
              formato="poster"
              icone="estrela"
              tema="estrela"
              carta={3}
              tom="azul"
              sobretitulo={t("Grátis")}
              titulo={t("O seu mapa astral")}
              linha={t("O céu do instante em que você nasceu: planetas, Ascendente e casas.")}
              preco={null}
            >
              <MapaAstral slug={slug} cor={cor} tm={p.tmapa} nascimento={dados.contato.nascimento} tx={tx} tl={p.tleituraDoMapa} leitura={p.leituraDoMapa} />
            </CartaoDaVitrine>
            {p.planoSemanal ? (
              <CartaoDaVitrine
                formato="poster"
                icone="estrela"
                tema="estrela"
                carta={10}
                tom="lilas"
                sobretitulo={p.planoSemanal.ativo ? t("Ativo") : null}
                titulo={p.planoSemanal.nome}
                linha={t("Toda semana, uma pergunta às cartas, um sonho e a sua mão; toda manhã, a sua carta lida para você.")}
                preco={null}
              >
                <PlanoSemanalDoCliente slug={slug} cor={cor} tx={tx} tp={p.tplano} plano={p.planoSemanal} />
              </CartaoDaVitrine>
            ) : null}
            {p.circulo ? (
              <CartaoDaVitrine
                formato="poster"
                icone="lua"
                tema="lua"
                tom="lilas"
                sobretitulo={p.circulo.ativo ? t("Ativo") : null}
                titulo={p.circulo.nome}
                abreCom={EVENTO_ABRIR_CIRCULO}
                linha={t("Todo mês, um ritual simples e uma pergunta respondida com uma carta.")}
                preco={p.circulo.preco}
              >
                <CirculoDoCliente
                  slug={slug}
                  cor={cor}
                  tx={tx}
                  {...p.circulo}
                  creditosPorMes={p.creditosDoCirculo ? `${t("Todo mês:")} +${p.creditosDoCirculo} ${t("créditos para usar nas leituras")}` : null}
                />
              </CartaoDaVitrine>
            ) : null}
            {p.anoPessoal ? (
              <CartaoDaVitrine
                formato="poster"
                icone="estrela"
                tema="estrela"
                carta={11}
                tom="ouro"
                sobretitulo={`${p.anoPessoal.ano} · ${p.anoPessoal.numero}`}
                titulo={t("Seu Ano Pessoal")}
                linha={t("A leitura do ano que começa no seu aniversário.")}
                preco={p.anoPessoal.pago ? t("Liberado") : p.anoPessoal.preco}
              >
                <AnoPessoalDoCliente slug={slug} cor={cor} tx={tx} to={to} {...p.anoPessoal} />
              </CartaoDaVitrine>
            ) : null}
            {p.presente ? (
              <CartaoDaVitrine formato="poster" icone="presente" tema="presente" tom="verde" titulo={t("Dê uma pergunta de presente")} linha={t("Alguém que você ama ganha uma pergunta para as cartas.")} preco={p.presente.preco}>
                <PresenteDoCliente slug={slug} cor={cor} tx={tx} to={to} preco={p.presente.preco} presentes={p.presente.presentes} />
              </CartaoDaVitrine>
            ) : null}
          </Prateleira>
        ) : null}

        {temCaminho ? (
          <Prateleira titulo={t("Seu caminho")} testId="area-prateleira-caminho">
            {p.grimorio.length > 0 ? (
              <CartaoDaVitrine icone="livro" tema="livro" tom="lilas" titulo={t("Seu grimório")} linha={`${p.grimorio.length} ${t("cartas que já saíram para você")}`}>
                <GrimorioDaArea cartas={p.grimorio} tg={p.tg} />
              </CartaoDaVitrine>
            ) : null}
            {p.luaDoMes ? (
              <CartaoDaVitrine icone="lua" tema="fases" tom="azul" titulo={t("Sua lua do mês")} linha={t("O seu mês com as cartas, para guardar ou compartilhar.")}>
                <LuaDoMes slug={slug} cor={cor} versao={p.luaDoMes.versao} tl={p.tl} />
              </CartaoDaVitrine>
            ) : null}
          </Prateleira>
        ) : null}

        {/* O segundo pedido (aniversário) só depois de o primeiro (e-mail) estar resolvido. */}
        {dados.contato.email && !dados.contato.nascimento ? <AniversarioDoCliente slug={slug} cor={cor} tx={tx} /> : null}

        <div className="space-y-2">
          <LinhaDaVitrine icone="coracao" titulo={t("O que você gostaria de receber de nós?")} testId="area-linha-desejo">
            <DesejoDoCliente slug={slug} cor={cor} tx={tx} />
          </LinhaDaVitrine>
          {p.contribuicao ? (
            <LinhaDaVitrine icone="mao-com-coracao" titulo={t("Contribua com o templo")} testId="area-linha-contribuicao">
              <ContribuicaoDoCliente slug={slug} cor={cor} tx={tx} ts={p.ts} minimoCents={p.contribuicao.minimoCents} minimo={p.contribuicao.minimo} />
            </LinhaDaVitrine>
          ) : null}
        </div>
      </div>
    </>
  );

  const rodape = (
    <footer className="mx-auto max-w-xl px-4 pt-10 text-center" data-testid="area-rodape">
      <p className={`${SERIF} text-lg text-[#f2eadb]`}>{titulo}</p>
      {/* Sem razão social/CNPJ a assinatura é o próprio título: repetir "Meu Mistério" embaixo não diz nada. */}
      {p.assinatura !== titulo ? (
        <p className={`mt-1 ${DETALHE}`}>
          {t("Área oficial de")} {p.assinatura}
        </p>
      ) : null}
      <form action={`/c/${slug}/sair`} method="post" className="mt-3">
        <button type="submit" className="inline-flex min-h-11 items-center px-3 text-xs text-[#9db5a6] underline underline-offset-4">
          {t("Sair deste aparelho")}
        </button>
      </form>
      <SeletorDeIdiomaDaArea atual={p.idioma} />
    </footer>
  );

  return (
    <main className={`${p.classeDaFonte} ${PAGINA} ${p.mesa ? "pb-44" : "pb-32"}`}>
      <ProvedorDasCartas fotos={p.cartas ?? {}}>
        <AppNoCelular slug={slug} />
      <EtapasDaArea slug={slug} inicial={dados.trabalhos} te={p.te} cor={cor} tag={tag} fuso={fuso}>
        <AbasDaArea
          inicial={p.abaInicial ?? "hoje"}
          rotulos={rotulos}
          rotuloDaBarra={t("Atalhos da sua área")}
          cor={cor}
          paineis={{ hoje, trabalho, conversa, explorar, catalogo }}
          rodape={rodape}
          acao={
            p.mesa ? (
              <LevarAMesa
                testId="area-pergunte-as-cartas"
                className="flex h-[52px] w-full items-center gap-3 rounded-full border border-[#d9cba8]/30 bg-[#0f231e]/85 px-5 text-left text-[15px] text-[#c4d3c5] shadow-[0_14px_34px_-14px_rgba(0,0,0,0.95)] backdrop-blur-xl transition active:scale-[0.98] motion-reduce:transition-none"
              >
                <Sparkles className="size-[18px] shrink-0 text-[#e7d9b8]" aria-hidden />
                {t("Pergunte às cartas…")}
              </LevarAMesa>
            ) : null
          }
        />
      </EtapasDaArea>
      </ProvedorDasCartas>
      {p.analise ? <AnaliseNaArea a={p.analise} /> : null}
      {/* Quem chega do quiz com a leitura (`?leitura=`) lê primeiro; as 3 perguntas ficam para a próxima visita. */}
      {!p.perfil.feito && !p.leituraAberta ? (
        // Hoje redesenhado: com a carta ainda virada, as perguntas esperam ela ler a carta (`EntradaDepoisDaCarta`).
        p.redesenho && p.carta && !p.ritual.cartaJaRevelada ? (
          <EntradaDepoisDaCarta>
            <EntradaDaArea slug={slug} nome={dados.contato.primeiroNome} jaSabeONascimento={Boolean(dados.contato.nascimento)} tx={tx} te={p.tp} />
          </EntradaDepoisDaCarta>
        ) : (
          <EntradaDaArea slug={slug} nome={dados.contato.primeiroNome} jaSabeONascimento={Boolean(dados.contato.nascimento)} tx={tx} te={p.tp} />
        )
      ) : null}
    </main>
  );
}
