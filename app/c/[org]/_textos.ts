/**
 * Os textos da área do cliente, já traduzidos no servidor: as partes do
 * navegador não têm o provedor de idioma da equipe.
 */
import { FOCOS, NOME_DO_FOCO } from "@/lib/area-do-cliente/perfil";
import { SENTIMENTO, SENTIMENTOS, SINAL, TIPOS_DE_SINAL, type Sentimento, type TipoDeSinal } from "@/lib/area-do-cliente/sinais";
import type { TextosDosSinais } from "./_sinais";

import type { TextosDoAconteceu } from "./_aconteceu";
import type { TextosDoAviso } from "./_aviso";
import type { TextosDoInstalar } from "./_app-no-celular";
import type { TextosDaPrimeiraSemana } from "./_primeira-semana";
import type { TextosDoMapa } from "./_mapa";
import type { TextosDaLeituraDoMapa } from "./_leitura-do-mapa";
import type { TextosDaCarteira } from "./_carteira";
import type { TextosDoChat } from "./_chat";
import type { TextosDoCatalogo } from "./_catalogo";
import type { TextosDoRitual } from "./_ritual";
import type { TextosDaArea } from "./_client";
import type { TextosDaEntrada } from "./_entrada";
import type { TextosDasEtapas } from "./_etapas";
import type { TextosDoGrimorio } from "./_grimorio";
import type { TextosDaLuaDoMes } from "./_lua-do-mes";
import type { TextosDaMao } from "./_mao";
import type { TextosDoSonho } from "./_sonho";
import type { TextosDoPlano } from "./_plano-semanal";
import { textosDoOuvir } from "./_pagina-final-textos";
import type { TextosDaManha } from "./_manha";
import type { TextosDaVela } from "./_vela";
import type { TextosDaMeditacao } from "./_meditacao";
import type { TextosDaMesa } from "./_mesa";
import type { TextosDasOfertas } from "./_ofertas";
import type { TextosDasSimpatias } from "./_simpatias";

/** Os textos das partes que rodam no navegador, já traduzidos aqui no servidor. */
export function textosDoNavegador(t: (s: string) => string): TextosDaArea {
  return {
    entrarComGoogle: t("Entrar com Google"),
    ouComCodigo: t("ou receba um código no e-mail"),
    googleFalhou: t("Não deu para entrar com o Google agora. Tente de novo ou use o código no e-mail."),
    guardarComGoogle: t("Guardar com o Google"),
    seuEmail: t("Seu e-mail"),
    receberCodigo: t("Receber código"),
    enviando: t("Enviando…"),
    codigoEnviadoAntes: t("Se este e-mail estiver no seu cadastro, você recebeu um código de 6 números. Ele vale 10 minutos."),
    codigo: t("Código"),
    entrar: t("Entrar"),
    entrando: t("Entrando…"),
    usarOutroEmail: t("Usar outro e-mail"),
    semConexao: t("Sem conexão. Confira a internet e tente de novo."),
    naoFoiPossivel: t("Não foi possível agora. Tente de novo."),
    desejoTitulo: t("O que você gostaria de receber de nós?"),
    desejoObrigada: t("Obrigada por contar. A gente lê cada resposta. 💜"),
    desejoExemplo: t("Ex.: uma leitura sobre o meu trabalho, um ritual para a lua cheia…"),
    enviar: t("Enviar"),
    guardeSeuAcesso: t("Guarde seu acesso"),
    comSeuEmail: t("Salve seu e-mail para voltar a esta área em outro aparelho. Ao entrar, peça um código de acesso por e-mail."),
    salvar: t("Salvar"),
    prontoEntreCom: t("Pronto! Da próxima vez, entre com este e-mail:"),
    faleComAGente: t("Fale com a gente"),
    faleComAGenteConvite: t("Escreva para a gente. A resposta chega aqui mesmo."),
    escrevaAqui: t("Escreva sua mensagem…"),
    voce: t("Você"),
    nos: t("Nós"),
    enviada: t("Enviada. A gente responde por aqui."),
    conversaGuardada: t("O que a gente conversou"),
    conversaGuardadaConvite: t("Sua conversa com a gente, guardada para você reler quando quiser."),
    verConversaInteira: t("Ver a conversa inteira"),
    mostrarMenos: t("Mostrar menos"),
    revelar: t("Toque para revelar a sua carta"),
    cartaDoDia: t("Sua carta de hoje"),
    seuDiario: t("Seu diário"),
    diarioConvite: t("Um espaço para guardar suas reflexões e reler quando quiser."),
    diarioExemplo: t("Hoje eu…"),
    salvo: t("Salvo."),
    aniversarioTitulo: t("Quando é o seu aniversário? 🎂"),
    aniversarioConvite: t("Conta pra gente: no seu dia a gente prepara algo especial só para você."),
    aniversarioObrigada: t("Anotado! No seu dia tem surpresa. 💜"),
    circuloConvite: t("Todo mês: a energia do mês, um ritual simples para fazer em casa e uma pergunta sua respondida com uma carta. O conteúdo e a resposta ficam aqui na sua área. Cada pagamento dá 30 dias de acesso, sem renovação automática."),
    por30Dias: t("por 30 dias"),
    pagarComPix: t("Pagar com Pix"),
    pagarComCartao: t("Pagar com cartão"),
    copiarCodigo: t("Copiar código Pix"),
    codigoCopiado: t("Código copiado."),
    depoisDePagar: t("Depois de pagar, volte aqui e atualize a página: o acesso libera sozinho."),
    voceEstaNoCirculo: t("Você está no Círculo até"),
    renovar: t("Renovar por mais 30 dias"),
    conteudoPreparando: t("O conteúdo deste mês está sendo preparado…"),
    perguntaDoMes: t("Sua pergunta do mês"),
    perguntaExemplo: t("Ex.: o que preciso olhar no meu relacionamento agora?"),
    perguntar: t("Perguntar às cartas"),
    consultando: t("Tirando a sua carta…"),
    respostaChegando: t("Sua resposta está sendo preparada. Volte daqui a pouco."),
    tentarDeNovo: t("Tentar de novo"),
  };
}

/** Os textos das ofertas (presente, Ano Pessoal), já traduzidos. */
export function textosDasOfertas(t: (s: string) => string): TextosDasOfertas {
  return {
    presenteTitulo: t("Dê uma pergunta de tarô de presente"),
    presenteConvite: t("Alguém que você ama ganha uma pergunta para as cartas. Após a confirmação do pagamento, o link aparece aqui para você copiar e enviar à pessoa."),
    presenteParaQuem: t("Para quem é? (opcional)"),
    presenteParaQuemExemplo: t("Ex.: Ana"),
    seusPresentes: t("Seus presentes"),
    presenteNaoUsado: t("ainda não usado"),
    presenteUsado: t("já usado ✓"),
    copiarLink: t("Copiar link"),
    linkCopiado: t("Link copiado."),
    mandarPeloWhatsapp: t("Mandar pelo WhatsApp"),
    mensagemDoPresente: t("Tenho um presente para você: uma pergunta para as cartas. Abra aqui:"),
    anoPessoalTitulo: t("Seu Ano Pessoal"),
    anoPessoalConvite: t("A leitura do ano que começa no seu aniversário: o tema do ano, uma orientação para cada trimestre e três intenções para você. Após a confirmação do pagamento, a leitura é preparada em texto e aparece aqui na sua área."),
    anoPessoalPreparando: t("A leitura do seu ano está sendo preparada…"),
  };
}

/** Os textos de "Sua lua do mês", já traduzidos. */
export function textosDaLuaDoMes(t: (s: string) => string): TextosDaLuaDoMes {
  return {
    titulo: t("Sua lua do mês"),
    convite: t("O seu mês com as cartas num cartão para guardar ou mandar para quem você quiser. Suas perguntas e o seu diário não aparecem."),
    compartilhar: t("Compartilhar"),
    preparando: t("Preparando…"),
    baixada: t("Imagem salva no seu aparelho."),
    naoDeu: t("Não foi possível preparar a imagem agora. Tente de novo em instantes."),
    textoDoCompartilhar: t("A minha lua do mês ✨"),
  };
}

/** Os textos do Grimório, já traduzidos. `{n}` é o número de vezes. */
export function textosDoGrimorio(t: (s: string) => string): TextosDoGrimorio {
  return {
    titulo: t("Seu grimório"),
    convite: t("As cartas que já saíram para você. Toque numa para lembrar o que ela disse."),
    saiuVezes: t("saiu {n} vezes"),
    ultimaPergunta: t("Última vez, na pergunta:"),
    verTodas: t("Ver todas"),
    verMenos: t("Ver menos"),
  };
}

/** Os textos das simpatias e da contribuição, já traduzidos. Nenhum promete resultado. */
export function textosDasSimpatias(t: (s: string) => string): TextosDasSimpatias {
  return {
    titulo: t("Simpatias"),
    convite: t("Simpatias para cuidar da sua intenção. Faça em casa, no seu tempo, ou peça para o templo fazer por você."),
    fazerEmCasa: t("Fazer em casa"),
    materiais: t("Você vai precisar de"),
    passoAPasso: t("Passo a passo"),
    cuidado: t("Cuidado"),
    soNoCirculo: t("O passo a passo é de quem está no Círculo. Entre no Círculo para receber todas as simpatias."),
    temploFaz: t("O templo faz por mim"),
    temploFazExplica: t("O templo faz esta simpatia por você e avisa aqui na sua área quando for feita."),
    paraQuem: t("Para quem é, ou qual é a sua intenção? (opcional)"),
    paraQuemExemplo: t("Ex.: harmonia em casa"),
    seusPedidos: t("Feitas pelo templo"),
    vaiFazer: t("o templo vai fazer"),
    feitaEm: t("feita em"),
    semPromessa: t("Simpatia é um cuidado com a sua intenção, não uma promessa de resultado."),
    contribuicaoTitulo: t("Contribua com o templo"),
    contribuicaoTexto: t("Uma contribuição voluntária, no valor que você quiser, para manter o templo. Ela não muda o seu atendimento nem promete nada em troca."),
    contribuicaoValor: t("Valor (R$)"),
    contribuicaoMinimo: t("A partir de"),
  };
}

/** Os textos das etapas do trabalho, já traduzidos. */
export function textosDasEtapas(t: (s: string) => string): TextosDasEtapas {
  return {
    etapaDeHoje: t("Sua etapa de hoje"),
    de: t("de"),
    fizEstaEtapa: t("Fiz esta etapa"),
    desfazer: t("desfazer"),
    feitaEm: t("feita em"),
    verTrabalho: t("Ver o trabalho inteiro"),
    concluido: t("Você concluiu todas as etapas"),
    etapasFeitas: t("etapas feitas"),
    naoFoiPossivel: t("Não foi possível agora. Tente de novo."),
    semConexao: t("Sem conexão. Confira a internet e tente de novo."),
    jaFizTodas: t("Já fiz todas as etapas"),
    eAgora: t("E agora?"),
    proximoPasso: t("Quando sentir que é hora, este pode ser o seu próximo passo:"),
    conhecer: t("Conhecer"),
    contarComoFoi: t("Contar como foi"),
    chegaComORestante: t("Esta etapa chega quando o restante do trabalho for acertado."),
    falarNaConversa: t("Falar na conversa"),
  };
}

/** Os textos da Mesa de leituras, já traduzidos. `empresa` entra no aviso de que a leitura é automática. */
export function textosDaEntrada(t: (s: string) => string): TextosDaEntrada {
  const focos = Object.fromEntries(
    FOCOS.map((f) => [f, { nome: t(NOME_DO_FOCO[f].nome), tema: t(NOME_DO_FOCO[f].tema), simbolo: NOME_DO_FOCO[f].simbolo }]),
  ) as TextosDaEntrada["focos"];
  return {
    passo: t("{n} de {total}"),
    perguntaDoFoco: t("o que mais pede cuidado na sua vida agora?"),
    perguntaDoPeso: t("Em uma frase, o que está pesando?"),
    dicaDoPeso: t("Só você e a sua área leem isto. Pode deixar em branco."),
    perguntaDoNascimento: t("Quando você nasceu?"),
    dicaDoNascimento: t("Para eu te mostrar o céu do dia em que você chegou. Pode pular."),
    continuar: t("Continuar"),
    pular: t("Pular"),
    preparando: t("Preparando a sua área…"),
    pronta: t("A sua área está pronta"),
    solEm: t("Sol em"),
    luaEm: t("Lua em"),
    ou: t("ou"),
    paraCuidarDe: t("Ela foi preparada para cuidar de"),
    entrar: t("Entrar na minha área"),
    focos,
  };
}

export function textosDoAviso(t: (s: string) => string): TextosDoAviso {
  return {
    titulo: t("A sua carta, todo dia"),
    gostou: t("Gostou?"),
    queroReceber: t("Quero receber"),
    convite: t("Receba um aviso às {hora} quando a sua carta do dia abrir."),
    contencao: t("E outro quando eu te responder na conversa. Desligue quando quiser."),
    ativar: t("Ativar aviso"),
    ativando: t("Ativando…"),
    instalar: t("Instalar o app"),
    agoraNao: t("Agora não"),
    ligado: t("Aviso diário ligado às {hora}"),
    premio: t("Ative e ganhe {n} créditos para as suas leituras."),
    ganhou: t("{n} créditos na sua carteira"),
    desligar: t("Desligar"),
    bloqueado: t("Os avisos deste site estão bloqueados no seu navegador. Para receber, libere as notificações nas configurações do navegador."),
    iphone: t("No iPhone: toque em Compartilhar, depois em Adicionar à Tela de Início. Abra a área pelo ícone novo e ative o aviso aqui."),
    falhou: t("Não foi possível ativar agora. Tente de novo em instantes."),
    amanha: t("Amanhã tem uma carta nova para você."),
    meAvise: t("Me avise amanhã"),
  };
}

export function textosDoInstalar(t: (s: string) => string): TextosDoInstalar {
  return {
    titulo: t("O app no seu celular"),
    texto: t("Abre com um toque, direto na sua área, sem procurar o link na conversa."),
    instalar: t("Instalar o app"),
    comoInstalar: t("Como instalar"),
    pronto: t("Pronto! Abra pelo ícone novo na sua tela."),
    passoCompartilhar: t("Toque em Compartilhar, na barra do Safari"),
    passoAdicionar: t("Escolha Adicionar à Tela de Início"),
    passoAbrir: t("Abra a área pelo ícone novo"),
    android: t("No menu ⋮ do navegador, toque em Instalar app ou Adicionar à tela inicial."),
    outroApp: t("Este navegador, de dentro de outro app, não instala. Toque em ⋮ ou ••• e escolha Abrir no navegador; depois instale por lá."),
    copiar: t("Copiar o link"),
    copiado: t("Link copiado"),
  };
}

export function textosDaPrimeiraSemana(t: (s: string) => string): TextosDaPrimeiraSemana {
  return {
    sobretitulo: t("Sua primeira semana · Dia {n} de {total}"),
    feito: t("Feito"),
    entrou: t("Você entrou"),
    amanha: t("Amanhã: {passo}"),
    fazerAgora: t("Fazer agora"),
    completaTitulo: t("Você completou a sua primeira semana"),
    completaTexto: t("{guia} já te conhece melhor. O que ela guardou de você fica na aba Você."),
    verMemoria: t("Ver o que ela lembra"),
    passos: {
      carta: { titulo: t("Revele a sua carta do dia"), porque: t("É por ela que {guia} começa a te conhecer: uma carta por dia, a mesma o dia todo.") },
      aviso: { titulo: t("Ligue o aviso da sua carta"), porque: t("Assim a carta te encontra, sem você precisar lembrar. Um aviso por dia, e você desliga quando quiser.") },
      diario: { titulo: t("Escreva uma linha no diário"), porque: t("O que a carta de hoje mexeu em você? Uma linha basta, e só você lê.") },
      sinais: { titulo: t("Anote um sinal"), porque: t("Alguém apareceu, sumiu ou mandou mensagem? Anotar ajuda a enxergar o padrão com calma.") },
      mesa: { titulo: t("Faça uma pergunta às cartas"), porque: t("Na mesa, você pergunta o que quiser e as cartas respondem na hora.") },
      vela: { titulo: t("Acenda uma vela por alguém"), porque: t("Uma intenção por 7 dias, por você ou por quem você ama.") },
      conversa: { titulo: t("Conte para {guia} como foi a sua semana"), porque: t("Ela lê e responde. É assim que o acompanhamento fica do seu jeito.") },
    },
  };
}

export function textosDaCarteira(t: (s: string) => string): TextosDaCarteira {
  return {
    titulo: t("Seus créditos"),
    seusCreditos: t("Saldo para usar em toda a sua área"),
    creditos: t("créditos"),
    umCreditoUmReal: t("Cada crédito vale R$ 1 nas leituras. Os créditos não vencem."),
    escolhaPacote: t("Escolha um pacote"),
    bonus: t("de bônus"),
    maisEscolhido: t("Mais escolhido"),
    pagarComPix: t("Pagar com Pix"),
    pagarComCartao: t("Pagar com cartão"),
    esperandoPagamento: t("Assim que o Pix cair, os créditos aparecem aqui sozinhos."),
    copiarCodigo: t("Copiar código Pix"),
    codigoCopiado: t("Código copiado"),
    chegaram: t("créditos chegaram"),
    extrato: t("Ver extrato"),
    semMovimento: t("Nenhum movimento ainda."),
    voltar: t("Voltar"),
    motivos: {
      pacote: t("Pacote de créditos"),
      circulo: t("Créditos do mês do Círculo"),
      leitura: t("Leitura na mesa"),
      devolucao: t("Devolução"),
      ajuste: t("Ajuste"),
      boas_vindas: t("Boas-vindas do plano"),
      indicacao: t("Indicação de uma amiga"),
      recompensa: t("Presente da sua área"),
    },
    indicacaoTitulo: t("Indique uma amiga"),
    indicacaoTexto: t("Mande o seu link para quem precisa. Quando ela fizer o primeiro trabalho, você ganha {creditos} créditos aqui."),
    indicacaoMandar: t("Mandar pelo WhatsApp"),
    indicacaoMensagem: t("Lembrei de você: este é o link do atendimento de tarot que eu uso. Se quiser conhecer, é só tocar:"),
    copiarLink: t("Copiar meu link"),
    linkCopiado: t("Link copiado"),
  };
}

export function textosDaMesa(t: (s: string) => string, empresa: string): TextosDaMesa {
  return {
    titulo: t("A Mesa"),
    automatica: `${t("As cartas abrem na hora, com a leitura escrita para você, nos métodos de")} ${empresa}.`,
    primeiraPor: t("Primeira leitura por"),
    leituraPor: t("Leitura por"),
    restamHoje: t("Leituras que você ainda pode abrir hoje:"),
    limiteDoDia: t("Por hoje a mesa já fez as suas leituras. Amanhã ela abre de novo para você."),
    suaPergunta: t("Sua pergunta"),
    dicaDaPergunta: t("Uma pergunta só, do seu jeito. Quanto mais clara, mais clara a leitura."),
    pagarComPix: t("Pagar com Pix"),
    pagarComCartao: t("Pagar com cartão"),
    esperandoPagamento: t("Esperando o pagamento"),
    copiarCodigo: t("Copiar o código Pix"),
    codigoCopiado: t("Código copiado"),
    embaralhando: t("Embaralhando as cartas"),
    recebeTitulo: t("Você recebe"),
    recebeCartas: t("As cartas tiradas para a sua pergunta, reveladas uma a uma"),
    recebeLeitura: t("A leitura escrita na hora, só para você"),
    recebeVoz: t("A leitura em voz, para ouvir quando quiser"),
    recebeGuardada: t("Tudo guardado aqui na sua área e no seu grimório"),
    respire: t("Respire fundo e pense na sua pergunta"),
    respireDica: t("Inspire enquanto a luz cresce, solte o ar enquanto ela diminui."),
    pularRitual: t("Pular"),
    escolhaTres: t("Concentre-se na sua pergunta e toque em três cartas."),
    escolhidas: t("escolhidas"),
    revelar: t("Revelar as cartas"),
    passosDaLeitura: [
      t("Suas três cartas estão na mesa"),
      t("Virando as cartas, uma a uma"),
      t("Lendo o que elas dizem juntas"),
      t("Escrevendo a sua leitura"),
    ],
    leituraDemorando: t("Leituras com mais camadas levam um pouquinho mais. Pode ficar aqui: ela já está chegando."),
    digitando: t("Lendo as suas cartas"),
    sintese: t("O que as cartas dizem juntas"),
    passo: t("Um passo para os próximos dias"),
    preparando: t("A leitura está sendo preparada. Toque abaixo em instantes."),
    tentarDeNovo: t("Tentar de novo"),
    voltarAMesa: t("Voltar para a mesa"),
    ciganaDeVerdade: t("Quer conversar mais sobre isso?"),
    falarComCigana: t("Conversar no chat"),
    minhasLeituras: t("Minhas leituras"),
    esperandoVoce: t("Uma leitura paga está esperando você"),
    abrirAMesa: t("Abrir a mesa"),
    voltar: t("Voltar"),
    usarCreditos: t("Usar"),
    creditos: t("créditos"),
    seusCreditos: t("Seus créditos"),
    comprarCreditos: t("Comprar créditos"),
    ouPagueSoEsta: t("ou pague só esta leitura:"),
    ouvirLeitura: t("Ouvir a leitura"),
    pausar: t("Pausar"),
    preparandoVoz: t("Preparando a voz…"),
    vozIndisponivel: t("A voz não está disponível agora. A leitura escrita continua aqui."),
    vozSendoPreparada: t("A sua leitura em áudio está sendo preparada com carinho. Fica pronta em alguns minutos — pode continuar por aqui."),
    posicoes: [t("O que pesa"), t("O que está em movimento"), t("O conselho das cartas")],
    gratisSelo: t("Você tem 1 pergunta grátis esta semana"),
    gratisExplica: t("Escolha o baralho, escreva a pergunta e use a sua pergunta grátis. Toda segunda-feira chega outra."),
    gratisUsar: t("Usar a minha pergunta grátis da semana"),
    gratisOu: t("ou pague esta leitura:"),
  };
}

/** Os textos do chat da área (`_chat.tsx`), já traduzidos. */
export function textosDoChat(t: (s: string) => string): TextosDoChat {
  return {
    online: t("online"),
    digitando: t("digitando…"),
    escrevaAqui: t("Mensagem"),
    enviar: t("Enviar"),
    gravarAudio: t("Gravar áudio"),
    gravando: t("Gravando"),
    pararEEnviar: t("Parar e enviar o áudio"),
    cancelar: t("Cancelar"),
    mandarFoto: t("Mandar foto"),
    copiarCodigo: t("Copiar código Pix"),
    codigoCopiado: t("Código copiado."),
    codigoPix: t("Pix copia e cola"),
    chavePix: t("Chave Pix"),
    copiarChave: t("Copiar chave Pix"),
    chaveCopiada: t("Chave copiada."),
    hoje: t("Hoje"),
    ontem: t("Ontem"),
    voce: t("Você"),
    semConversa: t("O chat ainda não está disponível. Tente de novo mais tarde."),
    comeceAqui: t("Escreva o que está no seu coração. A resposta chega aqui."),
    naoFoiPossivel: t("Não foi possível agora. Tente de novo."),
    semConexao: t("Sem conexão. Confira a internet e tente de novo."),
    microfoneNegado: t("Não deu para usar o microfone. Libere o microfone para esta página ou escreva a mensagem."),
    naoEnviada: t("Não enviada"),
    tentarDeNovo: t("Tentar de novo"),
    descartar: t("Descartar"),
    enviandoAnexo: t("Enviando"),
    transcricao: t("Ver o que foi dito"),
    voltar: t("Voltar"),
    ouvir: t("Ouvir"),
    pausar: t("Pausar"),
    velocidade: t("Velocidade do áudio"),
    avisoTitulo: t("Quer que eu te avise quando responder?"),
    avisoConvite: t("Receba um aviso no celular quando a resposta chegar, mesmo com o app fechado. Desligue quando quiser."),
    avisoSim: t("Sim, me avise"),
    materialEmPdf: t("Material em PDF"),
    conversaDeAntes: t("A nossa conversa de antes está toda aqui, nada se perdeu. Daqui pra frente eu te respondo por aqui."),
  };
}

/** Os textos do ritual de hoje (`_ritual.tsx`), já traduzidos. `{guia}` vira o nome da guia. */
export function textosDoRitual(t: (s: string) => string): TextosDoRitual {
  return {
    titulo: t("Seu ritual de hoje"),
    completo: t("Ritual de hoje completo"),
    completoTexto: t("Amanhã tem carta nova esperando por você."),
    rotulos: { carta: t("Sua carta"), diario: t("Diário"), conversa: t("Conversar") },
    conversaTitulo: t("O que está no seu coração? {guia} está aqui."),
    conversaTexto: t("Conte o que a carta te fez sentir, ou pergunte o que quiser. A resposta chega no chat, aqui na sua área."),
    conversar: t("Abrir o chat"),
    creditos: t("créditos"),
    continuar: t("Continuar"),
    opcional: t("Opcional"),
    noSeuRitmo: t("Um momento seu. No seu ritmo."),
    passoConcluido: t("Mais um momento guardado"),
    fimCarta: t("Hoje a sua carta foi {carta}."),
    respondeu: t("{guia} te respondeu."),
  };
}

export function textosDaMao(t: (s: string) => string): TextosDaMao {
  return {
    ...textosDoOuvir(t),
    titulo: t("Leitura da mão"),
    chamada: t("O que as linhas da sua mão dizem sobre você?"),
    gratis: t("Fotografe a palma da sua mão. A linha do coração você vê na hora, de graça."),
    fotografar: t("Fotografar minha mão"),
    dicas: [t("A mão que você mais usa, aberta e esticada."), t("De perto, com boa luz, sem flash."), t("Só a palma na foto, sem anéis no caminho.")],
    privacidade: t("A foto é usada só para a leitura e não fica guardada."),
    lendo: t("Lendo as linhas da sua mão…"),
    passosDaLeitura: [
      t("A foto da sua mão chegou"),
      t("Encontrando a palma e as linhas"),
      t("Olhando cada uma das linhas"),
      t("Escrevendo a sua leitura"),
    ],
    leituraDemorando: t("Leituras com mais camadas levam um pouquinho mais. Pode ficar aqui: ela já está chegando."),
    automatica: t("Leitura feita na hora a partir da sua foto, como orientação e reflexão."),
    vistoNaFoto: t("Na sua mão:"),
    abrirTudo: t("Abra a leitura inteira da sua mão"),
    abrirTudoTexto: t("As outras quatro linhas, a síntese e um passo para os próximos dias"),
    usarCreditos: t("Usar créditos"),
    creditos: t("créditos"),
    seusCreditos: t("Seus créditos"),
    pagarComPix: t("Pagar com Pix"),
    pagarComCartao: t("Pagar com cartão"),
    esperandoPagamento: t("Esperando o pagamento"),
    copiarCodigo: t("Copiar código Pix"),
    codigoCopiado: t("Código copiado."),
    sintese: t("A sua mão inteira"),
    passo: t("Um passo para os próximos dias"),
    novaFoto: t("Ler outra foto"),
    limiteDoDia: t("Por hoje já lemos as suas mãos. Amanhã você pode mandar outra foto."),
    adicionaisTitulo: t("Adicione à sua leitura"),
    adicionalNome: {
      duas_maos: t("As duas mãos"),
      pergunta: t("Uma pergunta sobre a leitura"),
    },
    adicionalTexto: {
      duas_maos: t("Depois de abrir, você fotografa a outra mão e recebe as duas lidas lado a lado: o que veio com você e o que você construiu."),
      pergunta: t("Depois de abrir, você escreve uma pergunta sobre a sua leitura e recebe a resposta aqui, na hora."),
    },
    total: t("Total"),
    outraChamada: t("Agora fotografe a outra mão, aberta e esticada, com a mesma luz."),
    fotografarOutra: t("Fotografar a outra mão"),
    lendoOutra: t("Comparando as duas mãos…"),
    perguntaChamada: t("Escreva uma pergunta sobre a sua leitura. A resposta é automática e chega aqui, na hora."),
    perguntaExemplo: t("Ex.: o que a minha mão diz sobre o meu trabalho este ano?"),
    enviarPergunta: t("Enviar pergunta"),
    respondendo: t("Escrevendo a resposta…"),
    suaPergunta: t("Você perguntou:"),
    nomes: {
      coracao: t("Linha do coração"),
      cabeca: t("Linha da cabeça"),
      vida: t("Linha da vida"),
      destino: t("Linha do destino"),
      sol: t("Linha do sol"),
    },
    temas: {
      coracao: t("amor e afeto"),
      cabeca: t("pensamento e decisões"),
      vida: t("vitalidade e mudanças"),
      destino: t("caminho e propósito"),
      sol: t("brilho e reconhecimento"),
    },
  };
}

/** A interpretação de sonhos (`_sonho.tsx`). */
export function textosDoSonho(t: (s: string) => string): TextosDoSonho {
  return {
    titulo: t("Interpretação de sonhos"),
    chamada: t("O que o seu sonho quer te dizer?"),
    gratis: t("Conte o que você sonhou. O símbolo principal do sonho você vê na hora, de graça."),
    placeholder: t("Eu estava numa casa antiga, a água começou a subir e minha mãe me chamava da janela…"),
    caracteres: t("caracteres"),
    interpretar: t("Interpretar meu sonho"),
    privacidade: t("Só você vê o seu sonho aqui na sua área."),
    lendo: t("Lendo os símbolos do seu sonho…"),
    passosDaLeitura: [
      t("O seu sonho chegou"),
      t("Encontrando os símbolos principais"),
      t("Lendo o que cada símbolo diz"),
      t("Escrevendo a sua interpretação"),
    ],
    leituraDemorando: t("Leituras com mais camadas levam um pouquinho mais. Pode ficar aqui: ela já está chegando."),
    automatica: t("Interpretação feita na hora a partir do que você contou, como símbolo e reflexão, nunca como previsão."),
    seuSonho: t("O seu sonho"),
    abrirTudo: t("Abra a interpretação inteira"),
    abrirTudoTexto: t("Os outros símbolos, a mensagem do sonho e um passo para os próximos dias"),
    usarCreditos: t("Usar créditos"),
    creditos: t("créditos"),
    seusCreditos: t("Seus créditos"),
    pagarComPix: t("Pagar com Pix"),
    pagarComCartao: t("Pagar com cartão"),
    esperandoPagamento: t("Esperando o pagamento"),
    copiarCodigo: t("Copiar código Pix"),
    codigoCopiado: t("Código copiado."),
    mensagem: t("A mensagem do sonho"),
    passo: t("Um passo para os próximos dias"),
    outroSonho: t("Contar outro sonho"),
    limiteDoDia: t("Por hoje já lemos os seus sonhos. Amanhã você pode contar outro."),
  };
}

/** O Plano da Semana (`_plano-semanal.tsx`). */
export function textosDoPlano(t: (s: string) => string): TextosDoPlano {
  return {
    convite: t("O seu cantinho semanal: comece cada semana sabendo o que as cartas e os seus sonhos dizem."),
    porSemana: t("por semana"),
    beneficios: [
      t("Uma pergunta às cartas toda semana, sem pagar (Tarot ou Baralho Cigano)."),
      t("Um sonho por semana interpretado inteiro: todos os símbolos, a mensagem e um passo."),
      t("Uma leitura da mão por semana, inteira: as cinco linhas."),
      t("Toda manhã, a sua carta do dia lida para você e a energia do dia pelo seu céu."),
    ],
    ativoAte: t("Ativo até"),
    nestaSemana: t("O que você tem nesta semana"),
    renovar: t("Pague a próxima semana quando quiser: os dias se somam, nenhum se perde."),
    soCartao: t("Pagamento no cartão, na sua moeda."),
    avisoDeRenovacao: t("No cartão, o plano renova sozinho toda semana, no mesmo valor. Cancele quando quiser, com um toque, aqui na sua área."),
    avisoDoPix: t("No Pix, você paga semana a semana."),
    renovaEm: t("Renova sozinho em"),
    cancelar: t("Cancelar renovação"),
    cancelada: t("Renovação cancelada. A sua semana continua valendo até o fim."),
    erroAoCancelar: t("Não foi possível cancelar agora. Tente de novo em instantes."),
  };
}

/** A sua manhã (`_manha.tsx`). */
export function textosDaManha(t: (s: string) => string): TextosDaManha {
  return {
    sobretitulo: t("Sua manhã"),
    carta: t("A sua carta, lida para você"),
    energia: t("A energia do seu dia"),
    gesto: t("Um gesto para hoje"),
    preparando: t("Escrevendo a sua manhã…"),
    tentarDeNovo: t("Tentar de novo"),
    convite: t("Com o plano, toda manhã a sua carta do dia vem lida para você, e a energia do dia vem pelo seu Sol e a sua Lua. E você acende uma vela de 7 dias por quem você ama."),
    verPlano: t("Conhecer o plano"),
    ouvir: t("Ouvir a sua carta"),
    gravando: t("Gravando a sua carta…"),
  };
}

/** Sinais dele (`_sinais.tsx`, 0990). */
export function textosDosSinais(t: (s: string) => string): TextosDosSinais {
  return {
    sobretitulo: t("Sinais dele"),
    pergunta: t("O que essa pessoa fez hoje? Marque num toque."),
    termometro: t("Termômetro dos sinais"),
    faixa: { frio: t("Frio"), morno: t("Morno"), aquecendo: t("Aquecendo"), quente: t("Quente") },
    subindo: t("Subindo"),
    caindo: t("Caindo"),
    estavel: t("Estável"),
    semSinais: t("Marque o primeiro sinal e o termômetro aparece."),
    outroSinal: t("Outro sinal"),
    ultimos: t("Últimos sinais"),
    hoje: t("hoje"),
    ontem: t("ontem"),
    haDias: t("há {n} dias"),
    aviso: t("O termômetro lê só o que você marcou aqui. É um espelho, não uma previsão."),
    rotulos: Object.fromEntries(TIPOS_DE_SINAL.map((tipo) => [tipo, t(SINAL[tipo].rotulo)])) as Record<TipoDeSinal, string>,
    comoFicou: t("E você, como ficou com isso?"),
    agoraNao: t("Agora não"),
    conversarSobre: t("Conversar sobre isso"),
    sentimentos: Object.fromEntries(
      SENTIMENTOS.map((s) => [s, { rotulo: t(SENTIMENTO[s].rotulo), devolucao: t(SENTIMENTO[s].devolucao) }]),
    ) as Record<Sentimento, { rotulo: string; devolucao: string }>,
  };
}

/** Por quem eu peço (`_vela.tsx`). */
export function textosDoAconteceu(t: (s: string) => string): TextosDoAconteceu {
  return {
    sobretitulo: t("Aconteceu?"),
    pergunta: t("Desde o seu trabalho de {produto}, alguma coisa mudou?"),
    sim: t("Sim, aconteceu"),
    aindaNao: t("Ainda não"),
    conte: t("Conte em uma frase o que aconteceu"),
    conteExemplo: t("Ex.: ele voltou a me procurar e conversamos com calma"),
    autorizo: t("Pode mostrar a minha história, sem o meu nome, para quem está passando pelo mesmo"),
    guardar: t("Guardar"),
    guardando: t("Guardando…"),
    obrigado: t("Que alegria! Guardei a sua história com carinho."),
    tempo: t("Cada caminho tem o seu tempo. Quer conversar sobre o que está sentindo?"),
    conversar: t("Conversar agora"),
  };
}

export function textosDaVela(t: (s: string) => string): TextosDaVela {
  return {
    sobretitulo: t("Por quem eu peço"),
    convite: t("Acenda uma vela de 7 dias por alguém que você ama, ou por você. Escrevemos uma oração para o seu pedido."),
    porQuem: t("Por quem você pede?"),
    porQuemExemplo: t("Ex.: a minha filha, o Pedro, por mim"),
    pedido: t("O que você pede para essa pessoa?"),
    pedidoExemplo: t("Ex.: que ela encontre um trabalho que a faça feliz"),
    acender: t("Acender a vela"),
    acendendo: t("Acendendo…"),
    por: t("Vela acesa por"),
    dia: t("Dia {n} de {total} da sua vela"),
    repita: t("Repita hoje"),
    gracaVeio: t("A graça já veio"),
    apagou: t("A sua vela se apagou"),
    pergunta: t("A graça veio?"),
    veio: t("Veio"),
    aindaNao: t("Ainda não"),
    obrigadaVeio: t("Que bom. Essa graça fica guardada no seu fio."),
    obrigadaAinda: t("Às vezes o tempo é outro. Você pode acender de novo, com o mesmo pedido."),
    acenderOutra: t("Acender uma nova vela"),
    gracas: t("Graças que você já marcou: {n}"),
  };
}

/** A meditação da semana (`_meditacao.tsx`). */
export function textosDaMeditacao(t: (s: string) => string): TextosDaMeditacao {
  return {
    sobretitulo: t("Sua meditação da semana"),
    minutos: t("{n} min"),
    ouvir: t("Ouvir a meditação"),
    pausar: t("Pausar"),
    preparando: t("Preparando a sua meditação…"),
    semVoz: t("A voz não está disponível agora. Você pode ler a meditação abaixo."),
    lerTexto: t("Ler o texto"),
    novaToda: t("Feita com o seu céu. Toda segunda-feira chega uma nova."),
  };
}

/** O mapa astral completo (`_mapa.tsx`). */
export function textosDaLeituraDoMapa(t: (s: string) => string): TextosDaLeituraDoMapa {
  return {
    titulo: t("A leitura do seu mapa"),
    chamada: t("O que o seu céu diz sobre você?"),
    gratis: t("A leitura do seu Sol sai na hora, de graça. A Lua, o Ascendente, Vênus, Marte e a síntese abrem depois."),
    pedir: t("Ler o meu mapa"),
    lendo: t("Lendo o seu céu…"),
    passosDaLeitura: [
      t("As posições do seu mapa estão aqui"),
      t("Lendo o Sol, a Lua e os planetas"),
      t("Juntando o que o seu céu diz"),
      t("Escrevendo a sua leitura"),
    ],
    leituraDemorando: t("Leituras com mais camadas levam um pouquinho mais. Pode ficar aqui: ela já está chegando."),
    automatica: t("Leitura automática, escrita a partir das posições do seu mapa, como orientação e reflexão."),
    abrirTudo: t("Abra a leitura inteira do seu mapa"),
    abrirTudoTexto: t("A Lua, o Ascendente, Vênus, Marte, a síntese e um passo para os próximos dias"),
    usarCreditos: t("Usar créditos"),
    creditos: t("créditos"),
    seusCreditos: t("Seus créditos"),
    pagarComPix: t("Pagar com Pix"),
    pagarComCartao: t("Pagar com cartão"),
    esperandoPagamento: t("Esperando o pagamento"),
    copiarCodigo: t("Copiar código Pix"),
    codigoCopiado: t("Código copiado."),
    sintese: t("O seu mapa inteiro"),
    passo: t("Um passo para os próximos dias"),
    em: t("em"),
    casa: t("casa"),
    nomes: { sol: t("Sol"), lua: t("Lua"), ascendente: t("Ascendente"), venus: t("Vênus"), marte: t("Marte") },
    temas: {
      sol: t("essência e brilho"),
      lua: t("emoções e acolhimento"),
      ascendente: t("o jeito de chegar"),
      venus: t("amor e afeto"),
      marte: t("coragem e desejo"),
    },
  };
}

export function textosDoMapa(t: (s: string) => string): TextosDoMapa {
  const nomes = ["Sol", "Lua", "Mercúrio", "Vênus", "Marte", "Júpiter", "Saturno", "Urano", "Netuno", "Plutão",
    "Áries", "Touro", "Gêmeos", "Câncer", "Leão", "Virgem", "Libra", "Escorpião", "Sagitário", "Capricórnio", "Aquário", "Peixes"];
  return {
    convite: t("Com a hora e a cidade em que você nasceu, o céu daquele instante: os dez planetas, o seu Ascendente e as doze casas."),
    data: t("Data de nascimento"),
    hora: t("Hora de nascimento"),
    naoSeiAHora: t("Não sei a hora"),
    semHora: t("Sem a hora, o mapa mostra os planetas do dia, sem Ascendente nem casas."),
    cidade: t("Cidade onde nasceu"),
    cidadeDica: t("Comece a digitar o nome da cidade"),
    nenhumaCidade: t("Não achei essa cidade. Se for pequena, escolha a cidade grande mais perto."),
    ver: t("Ver o meu mapa"),
    calculando: t("Calculando o seu céu…"),
    erro: t("Não foi possível calcular agora. Tente de novo em instantes."),
    ascendente: t("Ascendente"),
    meioDoCeu: t("Meio do Céu"),
    casa: t("casa"),
    retrogrado: t("retrógrado"),
    editar: t("Mudar data, hora ou cidade"),
    fonteDasCidades: t("Cidades: GeoNames (CC BY 4.0)"),
    nomes: Object.fromEntries(nomes.map((n) => [n, t(n)])),
  };
}

export function textosDoCatalogo(t: (s: string) => string): TextosDoCatalogo {
  return {
    aquiNaArea: t("Converse aqui, sem sair da área"),
    conversarAgora: t("Conversar agora"),
    maisGuias: t("Mais guias no WhatsApp"),
    nenhuma: t("Nenhuma guia disponível agora."),
  };
}

export function textosDaSequencia(t: (s: string) => string): import("./_sequencia").TextosDaSequencia {
  return {
    dias: t("{n} dias seguidos com a sua carta"),
    manter: t("Revele a carta de hoje para manter os seus {n} dias seguidos"),
    comecar: t("Revele a carta de hoje e comece a sua sequência"),
    faltam: t("faltam {n} para ganhar {c} créditos"),
    ganhou: t("Sete dias seguidos: {c} créditos na sua carteira"),
  };
}

export function textosDoCompartilhar(t: (s: string) => string): import("./_compartilhar-carta").TextosDoCompartilhar {
  return {
    compartilhar: t("Postar a minha carta no Status"),
    preparando: t("Preparando a imagem…"),
    baixada: t("Imagem salva. Poste no seu Status ou nos Stories."),
    naoDeu: t("Não foi possível preparar a imagem agora."),
    legenda: t("A minha carta de hoje ✨ Tire a sua: {link}"),
  };
}
