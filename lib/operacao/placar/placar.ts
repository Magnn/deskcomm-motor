/**
 * O PLACAR DA SEMANA — os mesmos números toda segunda, contra a média das 4 semanas anteriores.
 *
 * Por que existe: as análises de venda desta operação erraram quando não havia base fixa ("queda desde 04/12" era a
 * volta de um pico; "vendendo pouco hoje" era volume alto ainda sem tempo de comprar). O placar troca a impressão do
 * dia por uma régua que não muda de semana para semana:
 *
 *  - receita, vendas e tíquete da semana (estornos fora);
 *  - leads novas e, das que já têm 72 h, quantas ouviram um preço e quantas pagaram; receita por lead nova;
 *  - quanto da receita veio de quem já tinha comprado (recompra);
 *  - horas de pane: o tempo em que os avisos "Operação:" da saúde da operação ficaram abertos.
 *
 * Gasto com anúncio fica de fora de propósito: o placar sai por e-mail e WhatsApp, e o gasto fica no painel para quem
 * pode ver (mesma decisão do relatório da meta).
 */
import type pg from "pg";

import { PREFIXO_DO_TITULO } from "@/lib/operacao/saude/sinais";

export const TITULO_DO_PLACAR = "Placar da semana";

export interface SemanaDoPlacar {
  /** 0 = a semana que acabou; 1..4 = as anteriores. */
  k: number;
  inicio: string; // YYYY-MM-DD, no fuso da organização
  receitaCents: number;
  vendas: number;
  receitaRecompraCents: number;
  leads: number;
  /** Leads da semana que já têm 72 h: a base das taxas. */
  coorte: number;
  ouviramPreco: number;
  pagaram72h: number;
  receita72hCents: number;
  horasDePane: number;
}

/**
 * `$1` organização, `$2` início da semana corrente (nulo = a segunda 00:00 desta semana no fuso), `$3` fuso. Uma linha por semana, k = 0..4.
 * Toda tabela é filtrada pela organização do parâmetro. Medido em produção em 19/12/2026: 0,7 s.
 */
export const CONSULTA_DO_PLACAR = `
with p as (select $1::uuid as org, coalesce($2::timestamptz, date_trunc('week', now() at time zone $3) at time zone $3) as fim),
semanas as (
  select k, (select fim from p) - (k + 1) * interval '7 days' as ini, (select fim from p) - k * interval '7 days' as fim
    from generate_series(0, 4) k
),
vendas as (
  select l.contact_id, l.occurred_at, l.amount_cents
    from revenue_ledger l, p
   where l.organization_id = p.org and l.event_type = 'charge' and l.amount_cents > 0
     and l.occurred_at >= p.fim - interval '38 days'
     and not exists (select 1 from revenue_ledger e
                      where e.organization_id = l.organization_id and e.event_type in ('refund', 'chargeback')
                        and e.external_event_id = l.external_event_id)
),
primeira_compra as (
  select l.contact_id, min(l.occurred_at) as em
    from revenue_ledger l, p
   where l.organization_id = p.org and l.event_type = 'charge' and l.amount_cents > 0 and l.contact_id is not null
   group by 1
),
leads as (
  select m.contact_id, min(m.sent_at) as chegou
    from messages m, p
   where m.organization_id = p.org and m.direction = 'inbound'
   group by 1
  having min(m.sent_at) >= (select fim from p) - interval '35 days'
)
select s.k,
       to_char(s.ini at time zone $3, 'YYYY-MM-DD') as inicio,
       coalesce((select sum(v.amount_cents) from vendas v where v.occurred_at >= s.ini and v.occurred_at < s.fim), 0)::bigint as receita_cents,
       (select count(*) from vendas v where v.occurred_at >= s.ini and v.occurred_at < s.fim)::int as vendas,
       coalesce((select sum(v.amount_cents) from vendas v join primeira_compra pc using (contact_id)
                  where v.occurred_at >= s.ini and v.occurred_at < s.fim and v.occurred_at > pc.em + interval '1 hour'), 0)::bigint as receita_recompra_cents,
       (select count(*) from leads l where l.chegou >= s.ini and l.chegou < s.fim)::int as leads,
       (select count(*) from leads l where l.chegou >= s.ini and l.chegou < s.fim and l.chegou < now() - interval '72 hours')::int as coorte,
       (select count(*) from leads l where l.chegou >= s.ini and l.chegou < s.fim and l.chegou < now() - interval '72 hours'
           and exists (select 1 from messages o, p where o.organization_id = p.org and o.contact_id = l.contact_id and o.direction = 'outbound'
                        and o.sent_at between l.chegou and l.chegou + interval '72 hours' and o.body ~ 'R\\$ ?\\d'))::int as ouviram_preco,
       (select count(*) from leads l where l.chegou >= s.ini and l.chegou < s.fim and l.chegou < now() - interval '72 hours'
           and exists (select 1 from vendas v where v.contact_id = l.contact_id and v.occurred_at between l.chegou and l.chegou + interval '72 hours'))::int as pagaram_72h,
       coalesce((select sum(v.amount_cents) from leads l join vendas v using (contact_id)
                  where l.chegou >= s.ini and l.chegou < s.fim and l.chegou < now() - interval '72 hours'
                    and v.occurred_at between l.chegou and l.chegou + interval '72 hours'), 0)::bigint as receita_72h_cents,
       coalesce((select sum(extract(epoch from least(coalesce(i.resolved_at, now()), s.fim) - greatest(i.created_at, s.ini))) / 3600
                   from agent_inbox_items i, p
                  where i.organization_id = p.org and i.kind = 'other' and i.title like '${PREFIXO_DO_TITULO}%'
                    and i.created_at < s.fim and coalesce(i.resolved_at, now()) > s.ini), 0)::float as horas_de_pane
  from semanas s
 order by s.k`;

export async function lerPlacar(db: Pick<pg.Pool, "query">, organizationId: string, fuso: string, inicioDaSemanaCorrente: Date | null = null): Promise<SemanaDoPlacar[]> {
  const { rows } = await db.query<Record<string, string | number>>(CONSULTA_DO_PLACAR, [organizationId, inicioDaSemanaCorrente, fuso]);
  return rows.map((r) => ({
    k: Number(r.k),
    inicio: String(r.inicio),
    receitaCents: Number(r.receita_cents),
    vendas: Number(r.vendas),
    receitaRecompraCents: Number(r.receita_recompra_cents),
    leads: Number(r.leads),
    coorte: Number(r.coorte),
    ouviramPreco: Number(r.ouviram_preco),
    pagaram72h: Number(r.pagaram_72h),
    receita72hCents: Number(r.receita_72h_cents),
    horasDePane: Number(r.horas_de_pane),
  }));
}

const reais = (cents: number, casas = 0) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: casas, maximumFractionDigits: casas });
const pct = (x: number, casas = 0) => `${(x * 100).toFixed(casas).replace(".", ",")}%`;
const taxa = (parte: number, todo: number) => (todo > 0 ? parte / todo : 0);
const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function variacao(atual: number, base: number): string {
  if (base <= 0) return "";
  const d = (atual - base) / base;
  if (Math.abs(d) < 0.05) return ", estável";
  return `, ${d > 0 ? "+" : "−"}${Math.round(Math.abs(d) * 100)}%`;
}

export interface TextoDoPlacar {
  titulo: string;
  corpo: string;
}

/** O placar em texto. `null` quando a semana não teve movimento nenhum (organização parada não recebe placar vazio). */
export function textoDoPlacar(semanas: SemanaDoPlacar[]): TextoDoPlacar | null {
  const atual = semanas.find((s) => s.k === 0);
  if (!atual || (atual.vendas === 0 && atual.leads === 0)) return null;
  const antes = semanas.filter((s) => s.k > 0);

  const fimIso = new Date(Date.parse(`${atual.inicio}T12:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);
  const ticket = (s: SemanaDoPlacar) => (s.vendas > 0 ? s.receitaCents / s.vendas : 0);
  const conversao = (s: SemanaDoPlacar) => taxa(s.pagaram72h, s.coorte);
  const ouviu = (s: SemanaDoPlacar) => taxa(s.ouviramPreco, s.coorte);
  const porLead = (s: SemanaDoPlacar) => (s.coorte > 0 ? s.receita72hCents / s.coorte : 0);
  const recompra = (s: SemanaDoPlacar) => taxa(s.receitaRecompraCents, s.receitaCents);

  const m = {
    receita: media(antes.map((s) => s.receitaCents)),
    ticket: media(antes.map(ticket)),
    leads: media(antes.map((s) => s.leads)),
    ouviu: media(antes.map(ouviu)),
    conversao: media(antes.map(conversao)),
    porLead: media(antes.map(porLead)),
    recompra: media(antes.map(recompra)),
  };

  const linhas = [
    `Receita: ${reais(atual.receitaCents)} (média das 4 anteriores: ${reais(m.receita)}${variacao(atual.receitaCents, m.receita)})`,
    `Vendas: ${atual.vendas} · tíquete ${reais(ticket(atual))} (média ${reais(m.ticket)})`,
    `Leads novas: ${atual.leads} (média ${Math.round(m.leads)}${variacao(atual.leads, m.leads)})`,
    `Ouviram um preço em 72 h: ${pct(ouviu(atual))} (média ${pct(m.ouviu)})`,
    `Pagaram em 72 h: ${pct(conversao(atual), 1)} (média ${pct(m.conversao, 1)}${variacao(conversao(atual), m.conversao)})`,
    `Receita por lead nova em 72 h: ${reais(porLead(atual), 2)} (média ${reais(m.porLead, 2)})`,
    `Recompra: ${pct(recompra(atual))} da receita (média ${pct(m.recompra)})`,
    `Horas de pane: ${atual.horasDePane.toFixed(1).replace(".", ",")} h`,
  ];
  if (atual.coorte < atual.leads) {
    linhas.push(`(As taxas de 72 h contam as ${atual.coorte} leads que já tiveram 72 h; as do fim da semana entram no placar seguinte.)`);
  }
  return { titulo: `${TITULO_DO_PLACAR} — ${diaMes(atual.inicio)} a ${diaMes(fimIso)}`, corpo: linhas.join("\n") };
}
