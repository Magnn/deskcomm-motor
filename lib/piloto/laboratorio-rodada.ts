/**
 * A RODADA DO LABORATÓRIO no cron `piloto-de-trafego` (fase 4). A regra é de `laboratorio.ts`; aqui só leitura e
 * escrita. A cada hora:
 *  1. acompanha os testes abertos: variação ligada por alguém vira "no ar"; no ar há dias suficientes é julgada
 *     pela receita real contra o original; pronta e nunca ligada vence o prazo e fecha sem veredito;
 *  2. abre no máximo UM teste novo, para o anúncio que o piloto mandou "trocar o criativo" hoje: gera a variação no
 *     Estúdio (com a voz das clientes e a biblioteca), guarda com código CR-XXXXX e sobe PAUSADA ao lado do original.
 * Nada liga anúncio nem mexe em verba: quem liga é a pessoa, avisada na Central.
 */
import type { createAdminClient } from "@/lib/supabase/admin";
import { gerarCriativos, type Briefing } from "@/lib/criativos/gerar";
import { guardarAngulos } from "@/lib/criativos/guardados";
import { logger } from "@/lib/logger";
import { ErroNaMeta, lerTextoDoAnuncio, subirPausado } from "@/lib/plataformas-de-anuncio/meta/anuncio-com-texto-novo";
import { lerAnunciosComCompras, lerVeiculacaoDosAnuncios } from "@/lib/plataformas-de-anuncio/meta/insights";
import { diaNoFuso } from "@/lib/resultado/periodo";

import type { DecisaoDoPiloto } from "./decisoes";
import {
  briefingDaVariacao,
  DIAS_MAXIMOS_NO_AR,
  DIAS_MINIMOS_NO_AR,
  hipoteseDoTeste,
  julgarTeste,
  REGRA_DE_PARADA,
  testesParaAbrir,
  textoDoAprendizado,
  type EstadoDoTeste,
} from "./laboratorio";
import { funilDe, somaDias } from "./teste-historico";

type Admin = ReturnType<typeof createAdminClient>;
const DIA_MS = 86_400_000;

interface TesteGuardado {
  id: string;
  anuncio_original_id: string;
  anuncio_original_nome: string | null;
  estado: EstadoDoTeste;
  retorno_na_decisao: number | null;
  no_ar_em: string | null;
  encerrado_em: string | null;
  created_at: string;
  numeros: Record<string, unknown>;
  criativos: { codigo: string; meta_ad_id: string | null; angulo: { nome?: string; consciencia?: string; gancho?: string } } | null;
}

async function avisar(admin: Admin, org: string, titulo: string, corpo: string, severidade: "info" | "warn" = "info"): Promise<void> {
  await admin.from("agent_inbox_items").insert({ organization_id: org, kind: "other", severity: severidade, title: titulo, body: corpo, ref_kind: null, ref_id: null });
}

async function fechar(admin: Admin, org: string, t: TesteGuardado, estado: EstadoDoTeste, extra: { aprendizado?: string | null; numeros?: Record<string, unknown> }): Promise<void> {
  await admin
    .from("ads_piloto_testes")
    .update({ estado, encerrado_em: new Date().toISOString(), aprendizado: extra.aprendizado ?? null, numeros: { ...t.numeros, ...extra.numeros } })
    .eq("organization_id", org)
    .eq("id", t.id);
}

/** Passo 1. Devolve quantos testes mudaram de estado. */
async function acompanhar(admin: Admin, org: string, token: string, contaId: string, fuso: string, agora: Date, abertos: TesteGuardado[]): Promise<number> {
  let mudaram = 0;
  const prontos = abertos.filter((t) => t.estado === "pronto" && t.criativos?.meta_ad_id);
  const veiculacao = prontos.length ? await lerVeiculacaoDosAnuncios(token, contaId, prontos.map((t) => t.criativos!.meta_ad_id!)) : new Map<string, string>();
  for (const t of abertos.filter((x) => x.estado === "pronto")) {
    if (t.criativos?.meta_ad_id && veiculacao.get(t.criativos.meta_ad_id) === "ACTIVE") {
      await admin.from("ads_piloto_testes").update({ estado: "no_ar", no_ar_em: agora.toISOString() }).eq("organization_id", org).eq("id", t.id);
      mudaram += 1;
    } else if (agora.getTime() - new Date(t.created_at).getTime() >= DIAS_MAXIMOS_NO_AR * DIA_MS) {
      await fechar(admin, org, t, "sem_dado", { numeros: { motivo: "nunca_ligada" } });
      mudaram += 1;
    }
  }

  const hoje = diaNoFuso(agora, fuso);
  for (const t of abertos.filter((x) => x.estado === "no_ar" && x.no_ar_em && x.criativos?.meta_ad_id)) {
    const dias = Math.floor((agora.getTime() - new Date(t.no_ar_em!).getTime()) / DIA_MS);
    if (dias < DIAS_MINIMOS_NO_AR) continue;
    const teste = t.criativos!.meta_ad_id!;
    const de = diaNoFuso(new Date(t.no_ar_em!), fuso);
    const ate = somaDias(hoje, -1);
    const [meta, funil] = await Promise.all([lerAnunciosComCompras(token, contaId, { de, ate }, [teste, t.anuncio_original_id]), funilDe(admin, org, de, hoje)]);
    if (!meta.ok || !funil) continue;
    const janela = (ad: string) => ({ gastoCents: meta.dados.find((a) => a.adId === ad)?.gastoCents ?? 0, receitaCents: funil.get(ad)?.receita_cents ?? 0 });
    const v = julgarTeste({ teste: janela(teste), original: janela(t.anuncio_original_id), retornoNaDecisao: t.retorno_na_decisao, dias });
    if (!v) continue;
    const gastoCents = janela(teste).gastoCents;
    const aprendizado = textoDoAprendizado({ angulo: { nome: t.criativos!.angulo.nome ?? t.criativos!.codigo, ...t.criativos!.angulo }, original: t.anuncio_original_nome ?? t.anuncio_original_id, veredito: v, gastoCents });
    await fechar(admin, org, t, v.estado, { aprendizado, numeros: { retorno_teste: v.retornoTeste, retorno_base: v.retornoBase, dias: v.dias, gasto_teste_cents: gastoCents, de, ate } });
    await avisar(admin, org, `Laboratório — ${t.criativos!.codigo} ${v.estado === "venceu" ? "venceu" : v.estado === "perdeu" ? "perdeu" : "fechou"}`, aprendizado);
    mudaram += 1;
  }
  return mudaram;
}

/** Passo 2. Devolve se abriu um teste. */
async function abrir(admin: Admin, org: string, token: string, contaId: string, hoje: string, agora: Date, existentes: TesteGuardado[]): Promise<boolean> {
  const { data } = await admin
    .from("ads_piloto_decisoes")
    .select("id, objeto_tipo, objeto_id, objeto_nome, acao, motivo, numeros")
    .eq("organization_id", org)
    .eq("conta_id", contaId)
    .eq("dia", hoje)
    .eq("acao", "trocar_criativo");
  const decisoes = ((data ?? []) as { id: string; objeto_tipo: "anuncio"; objeto_id: string; objeto_nome: string | null; acao: "trocar_criativo"; motivo: string; numeros: Record<string, number | string | null> }[]).map(
    (d) => ({ id: d.id, objetoTipo: d.objeto_tipo, objetoId: d.objeto_id, objetoNome: d.objeto_nome ?? d.objeto_id, acao: d.acao, motivo: d.motivo, numeros: d.numeros }),
  );
  const [alvo] = testesParaAbrir(
    decisoes as (DecisaoDoPiloto & { id: string })[],
    existentes.map((t) => ({ anuncioOriginalId: t.anuncio_original_id, estado: t.estado, encerradoEm: t.encerrado_em })),
    agora,
  ) as (DecisaoDoPiloto & { id: string })[];
  if (!alvo) return false;

  const num = (k: string) => (typeof alvo.numeros[k] === "number" ? (alvo.numeros[k] as number) : null);
  // O teste é gravado ANTES de gerar: o índice único de teste aberto é a trava contra duas rodadas ao mesmo tempo.
  const { data: criado, error } = await admin
    .from("ads_piloto_testes")
    .insert({
      organization_id: org, conta_id: contaId, decisao_id: alvo.id, anuncio_original_id: alvo.objetoId, anuncio_original_nome: alvo.objetoNome,
      hipotese: hipoteseDoTeste({ angulo: "nova", original: alvo.objetoNome, retornoTotal: num("retorno_total"), retorno14d: num("retorno_14d") }),
      regra_de_parada: REGRA_DE_PARADA, retorno_na_decisao: num("retorno_14d"),
    })
    .select("id, anuncio_original_id, anuncio_original_nome, estado, retorno_na_decisao, no_ar_em, encerrado_em, created_at, numeros")
    .single();
  if (error) {
    if (error.code === "23505") return false;
    throw new Error(`teste: ${error.message}`);
  }
  const teste = { ...(criado as Omit<TesteGuardado, "criativos">), criativos: null } as TesteGuardado;
  const falhou = async (motivo: string) => {
    await fechar(admin, org, teste, "falhou", { numeros: { motivo } });
    logger.warn("[piloto.laboratorio] variação não saiu", { org, anuncio: alvo.objetoId, motivo });
    return true;
  };

  let original: { titulo: string | null; texto: string | null };
  try {
    original = await lerTextoDoAnuncio(token, alvo.objetoId);
  } catch (err) {
    return falhou(err instanceof ErroNaMeta ? `leitura: ${err.message}` : "leitura");
  }
  const briefing: Briefing = { produto: briefingDaVariacao({ nome: alvo.objetoNome, ...original }), objetivo: "venda", quantidade: 1, dias: 60 };
  const gerado = await gerarCriativos(admin, org, briefing);
  if (!gerado.ok) return falhou(`geração: ${gerado.codigo}`);
  const angulo = gerado.resultado.angulos[0];
  if (!angulo) return falhou("geração: vazia");
  const [guardado] = await guardarAngulos(admin, { organizationId: org, userId: null, briefing, angulos: [angulo] });
  if (!guardado) return falhou("guardar");
  await admin
    .from("ads_piloto_testes")
    .update({ criativo_id: guardado.id, hipotese: hipoteseDoTeste({ angulo: angulo.nome, original: alvo.objetoNome, retornoTotal: num("retorno_total"), retorno14d: num("retorno_14d") }) })
    .eq("organization_id", org)
    .eq("id", teste.id);
  if (angulo.fiscal.some((x) => x.gravidade === "bloqueia")) return falhou("fiscal da Meta barrou o texto");

  let metaAdId: string;
  try {
    metaAdId = await subirPausado(token, {
      anuncioBase: alvo.objetoId,
      nome: `${guardado.codigo} | ${angulo.nome}`.slice(0, 200),
      texto: { texto: angulo.texto_principal, titulo: angulo.titulo, descricao: angulo.descricao },
    });
  } catch (err) {
    return falhou(err instanceof ErroNaMeta ? `meta: ${err.message}` : "meta");
  }
  await admin
    .from("criativos")
    .update({ anuncio_base: alvo.objetoId, meta_ad_id: metaAdId, publicado_em: new Date().toISOString() })
    .eq("organization_id", org)
    .eq("id", guardado.id);
  await avisar(
    admin,
    org,
    `Laboratório — variação ${guardado.codigo} pronta para ligar`,
    [
      `O anúncio "${alvo.objetoNome}" cansou: ${alvo.motivo}`,
      `A variação "${angulo.nome}" está na Meta, PAUSADA, no mesmo conjunto e com a mesma mídia (anúncio ${guardado.codigo}). Só o texto muda.`,
      `Gancho: ${angulo.gancho}`,
      "Para testar, ligue o anúncio no Gerenciador. O piloto acompanha sozinho e julga pela receita real.",
      REGRA_DE_PARADA,
    ].join("\n\n"),
    "warn",
  );
  return true;
}

export async function rodadaDoLaboratorio(admin: Admin, e: { org: string; token: string; contaId: string; fuso: string; agora: Date }): Promise<{ abertos: number; mudaram: number }> {
  const hoje = diaNoFuso(e.agora, e.fuso);
  const { data, error } = await admin
    .from("ads_piloto_testes")
    .select("id, anuncio_original_id, anuncio_original_nome, estado, retorno_na_decisao, no_ar_em, encerrado_em, created_at, numeros, criativos(codigo, meta_ad_id, angulo)")
    .eq("organization_id", e.org)
    .eq("conta_id", e.contaId)
    .or(`estado.in.(pronto,no_ar),encerrado_em.gte.${new Date(e.agora.getTime() - 14 * DIA_MS).toISOString()}`)
    .limit(200);
  if (error) throw new Error(`testes: ${error.message}`);
  const existentes = (data ?? []) as unknown as TesteGuardado[];
  const mudaram = await acompanhar(admin, e.org, e.token, e.contaId, e.fuso, e.agora, existentes.filter((t) => t.estado === "pronto" || t.estado === "no_ar"));
  const abriu = await abrir(admin, e.org, e.token, e.contaId, hoje, e.agora, existentes);
  return { abertos: abriu ? 1 : 0, mudaram };
}
