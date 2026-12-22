/**
 * MÉTRICAS DO RELATÓRIO — o que uma linha crua da plataforma vira, e as contas feitas em cima.
 *
 * Puro: sem rede e sem banco. Três regras que todo o relatório herda daqui:
 *  - número AUSENTE não vira zero. Alcance e frequência não existem em toda quebra (a plataforma não
 *    os calcula por hora) e não SOMAM entre linhas: duas campanhas que alcançaram 1.000 pessoas cada
 *    não alcançaram 2.000 — parte é a mesma gente. Soma de alcance é `null`, e o relatório lê o
 *    alcance da linha da conta inteira;
 *  - sem resultado não há custo por resultado: `null`, nunca zero nem infinito;
 *  - ação que a plataforma conta duas vezes com nomes diferentes (a compra do conjunto do número e a
 *    mesma compra casada no pixel são a MESMA venda; `omni_purchase` as soma e fica fora) entra pelo maior, nunca pela soma.
 */
import type { AcaoDaPlataforma, LinhaDoRelatorioCrua } from "@/lib/plataformas-de-anuncio/meta/insights";

export interface Metricas {
  gastoCents: number;
  impressoes: number;
  /** `null` quando a leitura não trouxe, ou quando é soma de linhas (alcance não soma). */
  alcance: number | null;
  cliques: number;
  cliquesNoLink: number;
  /** Conversas iniciadas por mensagem (WhatsApp, Messenger, Direct). */
  conversas: number;
  /** Cadastros (formulário instantâneo ou pixel). */
  cadastros: number;
  /** Compras que a PLATAFORMA atribuiu — quem sabe quem pagou de verdade é o CRM. */
  compras: number;
  valorDeComprasCents: number;
  /** Interações com a publicação: curtida, comentário, compartilhamento, salvamento, clique. */
  engajamento: number;
  visualizacoesDeVideo: number;
  /** Vídeo assistido até o fim ou por 15 segundos. */
  thruplays: number;
}

export const METRICAS_VAZIAS: Metricas = {
  gastoCents: 0,
  impressoes: 0,
  alcance: null,
  cliques: 0,
  cliquesNoLink: 0,
  conversas: 0,
  cadastros: 0,
  compras: 0,
  valorDeComprasCents: 0,
  engajamento: 0,
  visualizacoesDeVideo: 0,
  thruplays: 0,
};

const ACAO_CONVERSA = ["onsite_conversion.messaging_conversation_started_7d"];
const ACAO_CADASTRO = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead", "onsite_web_lead"];
// SEM `omni_purchase`: desde a cópia da venda no pixel (#748, 14/12/2026) ele SOMA a compra do conjunto do número
// (`onsite_conversion.purchase`) com a mesma compra casada no pixel (`fb_pixel_purchase`). Medido em 22/12/2026 no ZAP 5617:
// 16 + 16 = 32 compras, R$ 1.313 + 1.323 = 2.636 — o dobro. As duas leituras são a mesma venda: vale a maior.
// shortcut: conta que vende pela loja da Meta E pelo site tem vendas distintas nos dois nomes; somar se aparecer.
const ACAO_COMPRA = ["purchase", "onsite_conversion.purchase", "offsite_conversion.fb_pixel_purchase"];
const ACAO_ENGAJAMENTO = ["post_engagement"];

const numero = (v: unknown): number => {
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : 0;
};

/** A maior contagem entre nomes que contam a mesma coisa. Somar dobraria. */
export function maiorEntre(acoes: readonly AcaoDaPlataforma[] | undefined, tipos: readonly string[]): number {
  let maior = 0;
  for (const a of acoes ?? []) {
    if (a.action_type && tipos.includes(a.action_type)) maior = Math.max(maior, numero(a.value));
  }
  return maior;
}

function somaDasAcoes(acoes: readonly AcaoDaPlataforma[] | undefined): number {
  return (acoes ?? []).reduce((s, a) => s + numero(a.value), 0);
}

const centavos = (valor: unknown): number => Math.max(0, Math.round(numero(valor) * 100));

export function metricasDaLinha(l: LinhaDoRelatorioCrua): Metricas {
  return {
    gastoCents: centavos(l.spend),
    impressoes: numero(l.impressions),
    alcance: l.reach === undefined ? null : numero(l.reach),
    cliques: numero(l.clicks),
    cliquesNoLink: numero(l.inline_link_clicks),
    conversas: maiorEntre(l.actions, ACAO_CONVERSA),
    cadastros: maiorEntre(l.actions, ACAO_CADASTRO),
    compras: maiorEntre(l.actions, ACAO_COMPRA),
    valorDeComprasCents: Math.round(maiorEntre(l.action_values, ACAO_COMPRA) * 100),
    engajamento: maiorEntre(l.actions, ACAO_ENGAJAMENTO),
    visualizacoesDeVideo: somaDasAcoes(l.video_play_actions),
    thruplays: somaDasAcoes(l.video_thruplay_watched_actions),
  };
}

/** Soma de linhas. Alcance vira `null` com mais de uma linha: alcance não soma. */
export function somar(lista: readonly Metricas[]): Metricas {
  if (lista.length === 1) return { ...lista[0]! };
  return lista.reduce<Metricas>(
    (s, m) => ({
      gastoCents: s.gastoCents + m.gastoCents,
      impressoes: s.impressoes + m.impressoes,
      alcance: null,
      cliques: s.cliques + m.cliques,
      cliquesNoLink: s.cliquesNoLink + m.cliquesNoLink,
      conversas: s.conversas + m.conversas,
      cadastros: s.cadastros + m.cadastros,
      compras: s.compras + m.compras,
      valorDeComprasCents: s.valorDeComprasCents + m.valorDeComprasCents,
      engajamento: s.engajamento + m.engajamento,
      visualizacoesDeVideo: s.visualizacoesDeVideo + m.visualizacoesDeVideo,
      thruplays: s.thruplays + m.thruplays,
    }),
    { ...METRICAS_VAZIAS },
  );
}

/** O resultado que a conta persegue: o que ela mais produziu, na ordem do funil de venda. */
export type TipoDeResultado = "conversas" | "cadastros" | "compras" | "cliquesNoLink";

export const NOME_DO_RESULTADO: Record<TipoDeResultado, { um: string; varios: string; custo: string }> = {
  conversas: { um: "conversa", varios: "conversas", custo: "custo por conversa" },
  cadastros: { um: "cadastro", varios: "cadastros", custo: "custo por cadastro" },
  compras: { um: "compra", varios: "compras", custo: "custo por compra" },
  cliquesNoLink: { um: "clique no link", varios: "cliques no link", custo: "custo por clique no link" },
};

/**
 * Compra manda quando existe (é o fim do funil); depois conversa, depois cadastro. Clique no link só
 * quando a conta não produziu nenhum dos três — é o resultado de quem anuncia para tráfego.
 */
export function resultadoPrincipal(total: Metricas): TipoDeResultado {
  if (total.compras > 0) return "compras";
  if (total.conversas > 0) return "conversas";
  if (total.cadastros > 0) return "cadastros";
  return "cliquesNoLink";
}

export interface Derivadas {
  /** Cliques no link ÷ impressões, em %. */
  ctrPct: number | null;
  cpcCents: number | null;
  cpmCents: number | null;
  frequencia: number | null;
  custoPorResultadoCents: number | null;
}

export function derivadas(m: Metricas, resultado: TipoDeResultado): Derivadas {
  const r = m[resultado];
  return {
    ctrPct: m.impressoes > 0 ? (m.cliquesNoLink / m.impressoes) * 100 : null,
    cpcCents: m.cliquesNoLink > 0 ? Math.round(m.gastoCents / m.cliquesNoLink) : null,
    cpmCents: m.impressoes > 0 ? Math.round((m.gastoCents / m.impressoes) * 1000) : null,
    frequencia: m.alcance && m.alcance > 0 ? m.impressoes / m.alcance : null,
    custoPorResultadoCents: r > 0 ? Math.round(m.gastoCents / r) : null,
  };
}

/** O imposto que a Meta cobra por cima da veiculação, pelo percentual que quem gerou informou. */
export function impostoCents(gastoCents: number, impostoPct: number | null): number | null {
  if (impostoPct === null || impostoPct <= 0) return null;
  return Math.round((gastoCents * impostoPct) / 100);
}
