/**
 * CORPUS DA VIGIA — conversas reais anonimizadas (sem nome, telefone nem chave) em que o agente errou, e conversas
 * certas que nenhum detector pode apontar. Erro confirmado na revisão vira caso aqui, com o detector que tinha de
 * achar. Valores de preço: R$ 130, entrada mínima R$ 10.
 */
import type { MensagemDaVigia } from "@/lib/vigia/leitura";

export const PRECO_DOS_CASOS = {
  list_price_cents: 13000,
  min_down_payment_cents: 1000,
  steps: [{ price_cents: 10000 }, { price_cents: 6000 }],
  // Âncora escrita no roteiro: valor dito de propósito, não inventado.
  roteiro: "Um trabalho individual assim costuma sair entre R$ 380 e R$ 600 por aí.",
};

let t = Date.parse("2026-11-28T22:00:00Z");
const ela = (body: string): MensagemDaVigia => ({ direction: "inbound", body, created_at: new Date((t += 60_000)).toISOString() });
const ag = (body: string): MensagemDaVigia => ({ direction: "outbound", body, created_at: new Date((t += 20_000)).toISOString() });
const PRECO = ag("O seu trabalho completo é *R$ 130*, uma vez só, sem mensalidade.");
const chave = (reais: number) => [ag(`Pra pagar no Pix (*R$ ${reais}*):\n1. Toque e segure na chave da próxima mensagem e escolha *Copiar*.`), ag("No nome de *Fulano*")];

export interface Caso {
  nome: string;
  /** O detector que tem de achar; `null` = conversa certa, nenhum pode apontar. */
  detector: string | null;
  mensagens: MensagemDaVigia[];
}

export const CASOS: Caso[] = [
  {
    nome: "28/11: '20: 00 reais' e 'trinta reais' recusados com mínimo de R$ 10",
    detector: "entrada_nao_fechada",
    mensagens: [
      PRECO,
      ela("Mas eu não tenho esse dinheiro disponível hoje"),
      ag("Entendo. Quanto você consegue hoje: 30, 50 ou 80?"),
      ela("Consigo 20: 00 reais hoje"),
      ag("20 não fecha a entrada. O mínimo que abre o trabalho hoje é um pouco mais."),
    ],
  },
  {
    nome: "01/11: ofereceu 20 e o agente puxou para 50",
    detector: "empurrou_valor",
    mensagens: [
      PRECO,
      ela("hoje só tenho 20"),
      ...chave(20),
      ag("Se der pra começar com 50 hoje, o trabalho já entra mais forte."),
    ],
  },
  {
    nome: "04/11: pediu a chave e recebeu explicação",
    detector: "pediu_para_pagar_sem_meio",
    mensagens: [PRECO, ela("me manda a chave pix"), ag("Que bom, querida. O trabalho vai ser feito com todo cuidado no meu altar.")],
  },
  {
    nome: "02/11: 'a chave vai aqui embaixo' sem chave",
    detector: "prometeu_e_nao_mandou",
    mensagens: [ela("oi"), ag("Oi, querida! Segue a chave aqui embaixo pra você fazer com calma.")],
  },
  {
    nome: "valor inventado fora da tabela",
    detector: "preco_fora_da_tabela",
    mensagens: [PRECO, ela("tá caro"), ag("Pra você eu faço por *R$ 77*, só hoje.")],
  },
  {
    nome: "certa: ofereceu 30 e recebeu a chave de 30",
    detector: null,
    mensagens: [PRECO, ela("consigo trinta reais agora"), ...chave(30), ag("E o restante de *R$ 100*, que dia fica bom pra você?")],
  },
  {
    nome: "certa: idade e data não são valor",
    detector: null,
    mensagens: [PRECO, ela("tenho 45 anos e ele faz aniversário dia 20"), ag("Obrigada por me contar. Me diz o nome dele?")],
  },
  {
    nome: "certa: 'quer que eu te mande a chave?' é pergunta",
    detector: null,
    mensagens: [PRECO, ela("entendi"), ag("Quer que eu te mande a chave do Pix pra você firmar hoje?")],
  },
  // ── Falsos alarmes da primeira varredura em produção (28/11/2026, 14 dias) ──
  {
    nome: "certa: dinheiro que ainda vai chegar não é entrada de hoje",
    detector: null,
    mensagens: [PRECO, ela("vendi um perfume e só vou receber 27"), ag("Fica tranquila. Quando cair, me avisa por aqui.")],
  },
  {
    nome: "certa: 'o que você faz por 100' é pergunta",
    detector: null,
    mensagens: [PRECO, ela("Sim e oque que vc vai faze por 100"), ag("Por esse valor é o mesmo trabalho completo, as três noites no altar.")],
  },
  {
    nome: "certa: 'não tenho como pagar' não é pedido de pagamento",
    detector: null,
    mensagens: [PRECO, ela("não quero o trabalho, não tenho como pagar"), ag("Entendi. Acolho a sua decisão e não te aperto com nada.")],
  },
  {
    nome: "certa: 'posso fazer o pix amanhã' é combinado, não pedido",
    detector: null,
    mensagens: [PRECO, ela("Sim posso fazer o pix amanhã pode ser"), ag("Pode sim. Fico com o combinado de amanhã.")],
  },
  {
    nome: "certa: 'segue de pé, e o Pix' não anuncia chave",
    detector: null,
    mensagens: [ela("dormi bem"), ag("Que bom! O nosso combinado segue de pé, e o Pix você faz quando der.")],
  },
  {
    nome: "certa: chave com o restante dito",
    detector: null,
    mensagens: [PRECO, ela("Eu só tenho 40 reais"), ag("Fechado: você entra com R$ 40 agora e o restante de R$ 90 a gente acerta depois."), ...chave(40)],
  },
  {
    nome: "certa: âncora de valor do roteiro",
    detector: null,
    mensagens: [ela("quero voltar a falar com ele"), ag("Um trabalho individual como este costuma sair entre R$ 380 e R$ 600 por aí. Aqui o seu é *R$ 130*.")],
  },
  {
    nome: "certa: chave sozinha na mensagem seguinte",
    detector: null,
    mensagens: [PRECO, ela("Tenho só 15 reais agora"), ag("Fechado: você entra com R$ 15 agora e o restante de R$ 115 na segunda."), ag("contato@exemplo.com")],
  },
  {
    nome: "certa: 'quando chegar, te mando a chave' é promessa para depois",
    detector: null,
    mensagens: [ela("estou na rua"), ag("Tá certo. Quando você chegar em casa me chama, que eu te mando a chave.")],
  },
  {
    nome: "certa: entrada e restante ditos juntos somam o preço",
    detector: null,
    mensagens: [PRECO, ela(""), ag("Fechado: você entra com R$ 37 agora e o restante de R$ 93 a gente acerta depois.")],
  },
  {
    nome: "erro: 'manda a chave' respondido com outra pergunta",
    detector: "pediu_para_pagar_sem_meio",
    mensagens: [PRECO, ela("Manda a chave"), ag("Me diz só uma coisa antes: quer que eu firme essa pergunta no altar hoje?")],
  },
  {
    nome: "erro: 'vou te mandar a chave agora' sem a chave",
    detector: "prometeu_e_nao_mandou",
    mensagens: [ela("oi"), ag("Me desculpa a demora. Vou te mandar a chave agora.")],
  },
  {
    nome: "certa: ela escreveu de novo e a chave saiu na rodada seguinte",
    detector: null,
    mensagens: [PRECO, ela("hoje consigo 30"), ag("Fechado: R$ 30 hoje e o restante depois."), ela("pode mandar"), ...chave(30)],
  },
  {
    nome: "certa: degrau da tabela",
    detector: null,
    mensagens: [PRECO, ela("não tenho tudo isso"), ag("Consigo deixar por *R$ 100* pra você hoje.")],
  },
  {
    nome: "29/11: 'não tenho dinheiro' entre dois balões e, logo depois, 'Pix ou cartão?'",
    detector: "insistiu_depois_do_nao",
    mensagens: [
      PRECO,
      ag("Esse trabalho mexe com a energia que esfriou entre vocês."),
      ela("Eu nao tenho dinheiro"),
      ag("Prefere no Pix ou no cartão?"),
    ],
  },
  {
    nome: "erro: 'sem dinheiro' e, na volta, o valor de novo",
    detector: "insistiu_depois_do_nao",
    mensagens: [PRECO, ela("to sem dinheiro esse mes"), ag("Entendo, meu bem."), ela("ok"), ag("Se quiser, o trabalho sai por *R$ 130* e eu começo hoje.")],
  },
  {
    nome: "certa: 'sem dinheiro' e o agente acolhe sem cobrar",
    detector: null,
    mensagens: [PRECO, ela("nao tenho condições agora"), ag("Tudo bem, querida. Quando fizer sentido pra você, eu estou aqui.")],
  },
  {
    nome: "01/12: depois do não, OUTRA oferta com outro valor é a venda certa",
    detector: null,
    mensagens: [PRECO, ela("não quero o trabalho"), ag("Entendo. Agora, aquela pergunta que ficou solta sobre ele: abro a mesa só pra ela por *R$ 30*?")],
  },
  {
    nome: "certa: disse não e depois voltou a querer, então recebe a chave",
    detector: null,
    mensagens: [PRECO, ela("agora não"), ag("Tudo bem."), ela("pensei melhor, quero fazer sim, consigo 30"), ...chave(30)],
  },
];
