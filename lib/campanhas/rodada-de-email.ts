/**
 * A RODADA DA CAMPANHA DE E-MAIL (migration 0973).
 *
 * ═══ Por que um LOTE por rodada, e não um por rodada como no WhatsApp ═══
 *
 * No WhatsApp o ritmo protege o NÚMERO: rajada queima o chip, e por isso a
 * rodada manda uma mensagem por número por minuto. E-mail não tem chip: quem
 * protege a reputação é o provedor, com limite por segundo e por dia. Uma por
 * minuto levaria três dias e meio para 5.000 pessoas. Aqui a rodada manda até
 * `LOTE_POR_RODADA`, e cada envio PERGUNTA de novo ao ritmo da campanha
 * (intervalo, janela, tetos) — quem pôs "60 por hora" recebe 60 por hora.
 *
 * ═══ O que é IGUAL à rodada do WhatsApp, de propósito ═══
 *
 * Os vetos por pessoa revalidados antes de cada envio (opt-out, recusa de
 * marketing, descadastro do e-mail, lista de exclusão), a reserva
 * `pending → sending` em compare-and-set, o estado final pelo DESFECHO do
 * envio (nunca pela ausência de exceção) e a conclusão só quando nada mais está
 * em voo. As peças são as mesmas funções, não cópias.
 *
 * ═══ Por que "enviado" é o fim da linha ═══
 *
 * O transporte devolve "aceito para entrega"; abertura e clique exigiriam
 * pixel de rastreio e webhook do provedor. Não entram nesta versão — e a tela
 * não inventa "lido" para e-mail: o funil dele para em "enviado".
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { marcaDaSaida } from "@/lib/branding/saida";
import { nomeDoContato } from "@/lib/contacts/rotulo-do-contato";
import { sendEmail } from "@/lib/email/roteador";
import { logger } from "@/lib/logger";
import { FUSO_PADRAO, fusoUtilizavel } from "@/lib/tempo/fusos";

import { lerConteudo } from "./conteudo";
import { descadastrouEmail, motivoParaExcluir, POR_EMAIL, recusouMarketing } from "./elegibilidade";
import { cabecalhosDeDescadastro, linksDeDescadastro, montarEmail, tokenDeDescadastro } from "./email";
import { hashDoEndereco } from "./exclusoes";
import { renderizar } from "./renderizador";
import { podeMandarAgora, proximaTentativa, type RitmoDaCampanha } from "./ritmo";

/**
 * Desfechos que não dizem nada sobre a PESSOA: o transporte não está
 * configurado, o domínio não foi verificado, o provedor pediu para esperar.
 */
const FALHAS_DA_INSTALACAO = new Set(["not_configured", "sem_url_publica", "dominio_nao_verificado", "rate_limited"]);

/** Quantos e-mails uma campanha manda num tique de cron (1 min). */
export const LOTE_POR_RODADA = 30;

export interface CampanhaDeEmail {
  id: string;
  organization_id: string;
  name: string;
  message_body: string | null;
  content_kind: string | null;
  template_name: string | null;
  template_language: string | null;
  template_values: unknown;
  flow_pointer_id: string | null;
  email_subject: string | null;
  email_reply_to: string | null;
  intervalo_segundos: number | null;
  janela_inicio_hora: number | null;
  janela_fim_hora: number | null;
  teto_diario: number | null;
  teto_horario: number | null;
}

interface Dependencias {
  /** Reserva `pending → sending` (a mesma da rodada do WhatsApp). */
  reservar: (admin: SupabaseClient, id: string, agora: Date) => Promise<{ reservado: boolean; erro?: string }>;
  /** Quantas saíram hoje/na última hora (a mesma conta da rodada do WhatsApp). */
  estado: (
    admin: SupabaseClient,
    campanhaId: string,
    agora: Date,
    fuso: string,
  ) => Promise<{ ultimoEnvio: Date | null; enviadasHoje: number; enviadasNaUltimaHora: number }>;
  enviar: typeof sendEmail;
}

interface DestinatarioRow {
  id: string;
  contact_id: string;
  recipient_address: string | null;
  rendered_body: string | null;
  contacts: {
    name: string | null;
    display_name: string | null;
    phone_number: string | null;
    email: string | null;
    is_blocked: boolean;
    is_anonymized: boolean;
    consent: unknown;
  } | null;
}

export type ResultadoDoEmail = { enviadas: number; pulados: number; esperando: boolean; detalhe: string };

/** O fuso da organização: a janela e a saudação do e-mail são da hora DELA. */
export async function fusoDaOrganizacao(admin: SupabaseClient, organizationId: string): Promise<string> {
  const { data } = await admin.from("organizations").select("timezone").eq("id", organizationId).maybeSingle();
  return fusoUtilizavel((data as { timezone?: string | null } | null)?.timezone, FUSO_PADRAO);
}

/** O que acompanha todo e-mail desta campanha: remetente e onde está a instalação. */
export async function contextoDoEnvio(organizationId: string): Promise<{ remetente: string; baseUrl: string }> {
  const marca = await marcaDaSaida(organizationId);
  return { remetente: marca.nome, baseUrl: process.env.NEXT_PUBLIC_APP_URL ?? "" };
}

/**
 * Manda UM e-mail desta campanha para uma pessoa. Usado pela rodada e pelo
 * teste — o teste que sai por outro caminho é o que passa e deixa o disparo
 * falhar.
 */
export async function enviarEmailDaCampanha(
  entrada: {
    campanha: Pick<CampanhaDeEmail, "id" | "organization_id" | "email_subject" | "email_reply_to">;
    contactId: string;
    para: string;
    corpo: string;
    nome: string | null;
    agora: Date;
    fuso: string;
    contexto: { remetente: string; baseUrl: string };
  },
  enviar: typeof sendEmail = sendEmail,
): Promise<{ ok: true; id: string | null } | { ok: false; codigo: string; detalhe: string }> {
  const { campanha } = entrada;
  if (!/^https?:\/\//.test(entrada.contexto.baseUrl)) {
    // Sem endereço público não há link de descadastro — e e-mail de campanha sem
    // descadastro não sai, nem para teste.
    return { ok: false, codigo: "sem_url_publica", detalhe: "NEXT_PUBLIC_APP_URL não está configurada." };
  }
  const variaveis = { nome: entrada.nome };
  const relogio = { agora: entrada.agora, fuso: entrada.fuso };
  const assunto = renderizar(campanha.email_subject ?? "", variaveis, relogio).texto.trim();
  if (assunto === "") return { ok: false, codigo: "sem_assunto", detalhe: "A campanha está sem assunto." };
  const corpo = renderizar(entrada.corpo, variaveis, relogio).texto;

  const token = tokenDeDescadastro({
    organizationId: campanha.organization_id,
    contactId: entrada.contactId,
    campaignId: campanha.id,
  });
  const links = linksDeDescadastro(entrada.contexto.baseUrl, token);
  const montado = montarEmail({ corpo, remetente: entrada.contexto.remetente, linkDeDescadastro: links.pagina });

  const r = await enviar({
    to: entrada.para,
    subject: assunto.slice(0, 200),
    html: montado.html,
    text: montado.text,
    fromName: entrada.contexto.remetente,
    replyTo: campanha.email_reply_to ?? undefined,
    headers: cabecalhosDeDescadastro(links.umClique),
    tags: [{ name: "campanha", value: campanha.id }],
  });
  if (!r.ok) {
    return { ok: false, codigo: r.error ?? "send_failed", detalhe: (r.details ?? r.error ?? "falhou").slice(0, 300) };
  }
  return { ok: true, id: r.id ?? null };
}

/**
 * Uma rodada de UMA campanha de e-mail: até `LOTE_POR_RODADA` envios, cada um
 * liberado pelo ritmo. Nunca lança: o erro de um destinatário vira `failed` com
 * o motivo, e o resto da fila segue.
 */
export async function rodarUmaCampanhaDeEmail(
  admin: SupabaseClient,
  campanha: CampanhaDeEmail,
  agora: Date,
  deps: Dependencias,
): Promise<ResultadoDoEmail> {
  const lido = lerConteudo(campanha);
  const fuso = await fusoDaOrganizacao(admin, campanha.organization_id);
  const ritmo: RitmoDaCampanha = {
    intervaloSegundos: campanha.intervalo_segundos,
    janelaInicioHora: campanha.janela_inicio_hora,
    janelaFimHora: campanha.janela_fim_hora,
    tetoDiario: campanha.teto_diario,
    tetoHorario: campanha.teto_horario,
  };

  const { data: fila } = await admin
    .from("campaign_recipients")
    .select(
      "id, contact_id, recipient_address, rendered_body, " +
        "contacts(name, display_name, phone_number, email, is_blocked, is_anonymized, consent)",
    )
    .eq("organization_id", campanha.organization_id)
    .eq("campaign_id", campanha.id)
    .eq("status", "pending")
    .or(`next_attempt_at.is.null,next_attempt_at.lte.${agora.toISOString()}`)
    .order("created_at", { ascending: true })
    .limit(LOTE_POR_RODADA);
  const pendentes = (fila ?? []) as unknown as DestinatarioRow[];
  if (pendentes.length === 0) return { enviadas: 0, pulados: 0, esperando: false, detalhe: "fila_vazia" };

  const contexto = await contextoDoEnvio(campanha.organization_id);
  let enviadas = 0;
  let pulados = 0;
  let estado = await deps.estado(admin, campanha.id, agora, fuso);

  for (const alvo of pendentes) {
    const contato = alvo.contacts;
    const motivo = motivoParaExcluir(
      {
        contactId: alvo.contact_id,
        telefone: contato?.phone_number ?? null,
        email: contato?.email ?? null,
        descadastrouEmail: descadastrouEmail(contato?.consent),
        bloqueado: !!contato?.is_blocked,
        anonimizado: !!contato?.is_anonymized,
        recusouMarketing: recusouMarketing(contato?.consent),
      },
      POR_EMAIL,
    );
    if (motivo) {
      await admin
        .from("campaign_recipients")
        .update({
          status: motivo === "opt_out" || motivo === "descadastrou_email" ? "opted_out" : "skipped",
          eligibility_status: "excluded",
          exclusion_reason: motivo,
          opted_out_at: motivo === "opt_out" || motivo === "descadastrou_email" ? agora.toISOString() : null,
        })
        .eq("id", alvo.id)
        .eq("status", "pending");
      pulados += 1;
      continue;
    }
    // O e-mail ATUAL do cadastro (a pessoa pode ter corrigido depois do snapshot).
    const para = (contato?.email ?? alvo.recipient_address ?? "").trim().toLowerCase();
    const { data: suprimido } = await admin
      .from("campaign_suppressions")
      .select("id")
      .eq("organization_id", campanha.organization_id)
      .eq("recipient_address_hash", hashDoEndereco(para))
      .maybeSingle();
    if (suprimido) {
      await admin
        .from("campaign_recipients")
        .update({ status: "skipped", eligibility_status: "excluded", exclusion_reason: "suprimido" })
        .eq("id", alvo.id)
        .eq("status", "pending");
      pulados += 1;
      continue;
    }

    const veto = podeMandarAgora(ritmo, estado, agora, fuso);
    if (!veto.pode) {
      // Espera não é falha. Marca QUANDO tentar de novo só no primeiro da fila:
      // os outros nem foram olhados, e a próxima rodada começa por ele.
      const proxima = proximaTentativa(veto, agora);
      if (proxima) {
        await admin
          .from("campaign_recipients")
          .update({ next_attempt_at: proxima.toISOString() })
          .eq("id", alvo.id)
          .eq("status", "pending");
      }
      return { enviadas, pulados, esperando: true, detalhe: `ritmo:${veto.motivo}` };
    }

    const reserva = await deps.reservar(admin, alvo.id, agora);
    if (!reserva.reservado) continue;

    if (!lido.ok) {
      await admin
        .from("campaign_recipients")
        .update({ status: "failed", last_error_code: "conteudo_incompleto", last_error_detail: lido.falta.slice(0, 300) })
        .eq("id", alvo.id)
        .eq("status", "sending");
      continue;
    }
    const corpo = alvo.rendered_body ?? (lido.conteudo.kind === "text" ? lido.conteudo.corpo : "");

    try {
      const r = await enviarEmailDaCampanha(
        { campanha, contactId: alvo.contact_id, para, corpo, nome: nomeDoContato(contato), agora, fuso, contexto },
        deps.enviar,
      );
      if (!r.ok && FALHAS_DA_INSTALACAO.has(r.codigo)) {
        // Falha da INSTALAÇÃO (ou do provedor), não da pessoa: marcar `failed`
        // queimaria a lista inteira, uma pessoa por minuto, com o mesmo erro. A
        // pessoa volta para a fila com o motivo à vista, e a rodada para aqui.
        await admin
          .from("campaign_recipients")
          .update({
            status: "pending",
            next_attempt_at: new Date(agora.getTime() + (r.codigo === "rate_limited" ? 5 : 30) * 60_000).toISOString(),
            last_error_code: r.codigo,
            last_error_detail: r.detalhe,
          })
          .eq("id", alvo.id)
          .eq("status", "sending");
        logger.warn("[campanha-email] transporte indisponível; rodada interrompida", {
          campanha: campanha.id,
          codigo: r.codigo,
        });
        return { enviadas, pulados, esperando: true, detalhe: `transporte:${r.codigo}` };
      }
      await admin
        .from("campaign_recipients")
        .update(
          r.ok
            ? { status: "sent", sent_at: agora.toISOString(), last_error_code: null, last_error_detail: null }
            : { status: "failed", last_error_code: r.codigo, last_error_detail: r.detalhe },
        )
        .eq("id", alvo.id)
        .eq("status", "sending");
      if (r.ok) {
        enviadas += 1;
        estado = {
          ultimoEnvio: agora,
          enviadasHoje: estado.enviadasHoje + 1,
          enviadasNaUltimaHora: estado.enviadasNaUltimaHora + 1,
        };
      }
    } catch (err) {
      logger.warn("[campanha-email] envio lançou", { campanha: campanha.id, destinatario: alvo.id });
      await admin
        .from("campaign_recipients")
        .update({
          status: "failed",
          last_error_code: "send_exception",
          last_error_detail: (err instanceof Error ? err.message : String(err)).slice(0, 300),
        })
        .eq("id", alvo.id)
        .eq("status", "sending");
    }
  }

  return { enviadas, pulados, esperando: false, detalhe: `lote:${enviadas}/${pulados}` };
}
