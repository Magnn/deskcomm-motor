/**
 * OFERTA PROATIVA — a configuração, num lugar só.
 *
 * Quem já conversou com o agente e não está mais na conversa recebe, no máximo uma vez por dia, UMA oferta
 * que cabe no que ela viveu ali: quem recebeu a leitura e não comprou ouve o produto de entrada; quem comprou
 * e falou de alguém ouve o produto seguinte. É DADO do agente (`followup.oferta_proativa` na versão
 * publicada), não fluxo desenhado: uma lista curta de ofertas, na ordem de prioridade, cada uma com a regra de
 * quem a recebe e o MOTIVO que o turno do agente lê para escrever a mensagem.
 *
 * O agente escreve o texto (ou decide não enviar); esta configuração só decide QUEM e QUAL. Quem decide o
 * ritmo é `espaco_segundos`: uma oferta por organização a cada tantos segundos, porque disparo em rajada é o
 * caminho mais curto para o número ser banido.
 *
 * Módulo folha (só zod): lido pela validação e pelo worker.
 */
import { z } from "zod";

/** Expressão regular válida (sem flags; o worker usa `i`). Vazia não é aceita: ausente = sem condição. */
const regex = z
  .string()
  .min(1)
  .max(600)
  .refine((s) => {
    try {
      new RegExp(s, "i");
      return true;
    } catch {
      return false;
    }
  }, "oferta_regex_invalida");

export const ofertaSchema = z
  .object({
    /** Identificador estável: é por ele que a repetição é contada. */
    id: z.string().regex(/^[a-z0-9_-]{1,40}$/),
    /** O que o turno do agente lê: o que oferecer, como, e o que NÃO fazer. */
    motivo: z.string().min(20).max(2000),
    /** `true` = só quem já comprou; `false` = só quem nunca comprou; ausente = todos. */
    so_quem_comprou: z.boolean().optional(),
    /** O agente já disse isto na conversa (ex.: entregou a leitura). Ausente = sem condição. */
    agente_ja_disse: regex.optional(),
    /** O cliente disse isto na conversa (ex.: falou de outra pessoa). Ausente = sem condição. */
    cliente_disse: regex.optional(),
    /** Se o agente disse isto nos últimos `dias_entre_repeticoes` dias, a oferta já foi feita. */
    ja_ofertada_se_agente_disse: regex.optional(),
    /** Se uma compra da pessoa tem produto que casa com isto, ela já tem e não recebe. */
    ja_tem_se_comprou: regex.optional(),
    /**
     * Só quem tem uma compra cujo produto casa com isto (ex.: quem comprou a pergunta recebe a oferta do
     * trabalho). É o oposto de `ja_tem_se_comprou`: aquele exclui quem tem, este exige.
     */
    so_se_comprou: regex.optional(),
    /**
     * A compra mais recente (entre as que casam com `so_se_comprou`, ou qualquer uma) tem pelo menos isto de
     * dias. Ex.: pedir depoimento só depois de a pessoa ter vivido a entrega. Exige que a pessoa tenha comprado.
     */
    compra_ha_pelo_menos_dias: z.number().int().min(1).max(90).optional(),
    /** O produto que esta oferta vende, como o pagamento o registra: é por ele que a meta do mês ordena. */
    produto: z.string().min(1).max(120).optional(),
    /**
     * Caminhos diferentes para a MESMA oferta (outro desejo, outra imagem, outra porta de entrada). A pessoa ouve um
     * por vez, em rodízio: a 1ª oferta usa o 1º, a 2ª o 2º... Assim quem ouve a oferta de novo não ouve o mesmo
     * discurso. Pode usar `{{preco:Nome}}`. Ausente = só o motivo.
     */
    angulos: z.array(z.string().min(20).max(600)).min(2).max(6).optional(),
    /** Dias até esta MESMA oferta voltar. `0` = volta sempre que couber (a pausa depois de um não continua valendo). */
    dias_entre_repeticoes: z.number().int().min(0).max(90).default(5),
    /**
     * Vai na frente da ordem pela meta e pelo valor, entre as que ela ainda não ouviu. É a escolha do dono por cima da
     * alavanca: medido em 01/12/2026, a Sinastria cabia e saiu 5 vezes em 7 dias, porque produto sem venda ainda não
     * tem valor por oferta e a alavanca o punha no fim.
     */
    na_frente: z.boolean().optional(),
    /**
     * Só depois que a pessoa RESPONDEU a isto: o agente disse algo que casa e ela falou depois. Ex.: a oferta menor só
     * depois da resposta à oferta principal — uma oferta na mesa por vez, e o silêncio nunca baixa o preço.
     */
    depois_da_resposta_a: regex.optional(),
  })
  .strict();

/**
 * O CALENDÁRIO DA OFERTA — o dinheiro da clientela tem dia. Medido na Cigana (06/10–13/12/2026): domingo fatura R$ 313/dia
 * contra R$ 430–530 nos outros; os dias 3–10 e o dia 30 são os mais fortes do mês. Nos dias fortes, o catálogo volta mais
 * cedo (`dias_entre_repeticoes` dividido); nos dias de segurar, a oferta proativa não sai e o atendimento só cultiva.
 * Dia da semana: 0 = domingo … 6 = sábado, no fuso da organização.
 */
export const calendarioSchema = z
  .object({
    dias_fortes_do_mes: z.array(z.number().int().min(1).max(31)).max(31).default([]),
    dias_fortes_da_semana: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    dias_de_segurar_da_semana: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    /** Nos dias fortes, o intervalo de repetição de cada oferta é dividido por isto. */
    divisor_da_repeticao: z.number().int().min(1).max(10).default(2),
  })
  .strict();

export const ofertaProativaSchema = z
  .object({
    enabled: z.boolean(),
    ofertas: z.array(ofertaSchema).min(1).max(12),
    /** Ritmo da organização: no mínimo isto entre duas ofertas, para qualquer pessoa. */
    espaco_segundos: z.number().int().min(30).max(3600).default(120),
    /** Teto de ofertas da organização por dia (fuso da organização). */
    maximo_por_dia: z.number().int().min(1).max(500).default(60),
    /** Só quem falou nos últimos tantos dias. */
    falou_nos_ultimos_dias: z.number().int().min(1).max(30).default(7),
    /** E está calado há pelo menos isto: conversa viva é do atendimento, não da oferta. */
    quieto_ha_minutos: z.number().int().min(10).max(1440).default(40),
    /**
     * Intervalo mínimo entre duas ofertas para a MESMA pessoa. `0` = sem relógio: a próxima sai quando couber. Com ou
     * sem ele, uma nova oferta proativa só sai depois que a pessoa voltou a falar desde a anterior (nunca duas em quem
     * ficou calada).
     */
    horas_entre_ofertas: z.number().int().min(0).max(720).default(20),
    /**
     * Depois que a pessoa recusou uma oferta ou disse que está sem dinheiro, nenhuma oferta proativa por tantas horas.
     * Passada a pausa, quem disse que está sem dinheiro ouve o passo menor (o mais barato do assunto dela, ou a entrada).
     */
    pausa_apos_recusa_horas: z.number().int().min(1).max(720).default(24),
    /** Faixa do dia (hora cheia, fuso da organização) em que a oferta pode sair: [inicio, fim). */
    hora_inicio: z.number().int().min(0).max(23).default(8),
    hora_fim: z.number().int().min(1).max(24).default(21),
    /** Quem disse isto em qualquer mensagem recente não recebe oferta nenhuma. */
    nao_oferecer_se_cliente_disse: regex.optional(),
    /** Dias de vender mais e dias de segurar (`lib/oferta-proativa/calendario.ts`). Ausente = todo dia igual. */
    calendario: calendarioSchema.optional(),
  })
  .strict()
  .refine((c) => c.hora_fim > c.hora_inicio, { path: ["hora_fim"], message: "oferta_faixa_invertida" })
  .refine((c) => new Set(c.ofertas.map((o) => o.id)).size === c.ofertas.length, {
    path: ["ofertas"],
    message: "oferta_id_repetido",
  });

export type Oferta = z.infer<typeof ofertaSchema>;
export type OfertaProativa = z.infer<typeof ofertaProativaSchema>;

/**
 * Desconfiança, pedido de parar, fome e sofrimento, em português: quem disse qualquer uma destas coisas não recebe
 * oferta, mesmo sem a organização ter escrito a sua. Somada à da organização, nunca trocada por ela.
 * O pedido de parar tem detector próprio (`lib/opt-out/deteccao.ts`), aplicado à parte.
 */
// Crise escrita abreviada também conta: em 21/10/2026 "Ate minha vd ja pensei em tirar" passou pela regra antiga.
export const NAO_OFERECER_PADRAO =
  "passando fome|nem (pra|para) (comer|comida|o b[áa]sico)|n[ãa]o tenho (o que|nada pra) comer|para de me|n[ãa]o me mand|parar atendimento|golpe|golpista|denunci|vou bloque|suic[ií]d|me matar|quero morrer|tirar minha vida|pensei em (me )?(tirar|matar|sumir)|(minha )?(vida|vd) j[áa] pensei|tirar a (minha )?(vida|vd)|acabar com (a minha vida|tudo)|n[ãa]o (quero|aguento) mais viver";

/**
 * Aperto de dinheiro: não fecha a porta, dá um tempo (`pausa_apos_recusa_horas`) e depois muda a oferta para o passo
 * menor. Decisão do dono, 27/11/2026: "só deve dar um tempo quando a pessoa recusar ou estiver sem dinheiro,
 * dependendo do caso oferecer algo mais barato ou entrada para acertar o restante depois".
 */
export const SEM_DINHEIRO_PADRAO = "n[ãa]o tenho,? (?:sou|t[ôo]|estou) |n[ãa]o posso pagar|n[ãa]o d[áa] pra pagar|(?:rua|venda|vendas|trabalho|servi[çc]o) (?:est[áa] |t[áa] )?frac|(?:fim|final) do m[eê]s|sem dinheiro|n[ãa]o tenho (dinheiro|condi)|n[ãa]o tenho (\\S+ ){0,2}(agora|hoje|no momento)|n[ãa]o tenho (o valor |dinheiro )?dispon[ií]vel|n[ãa]o cab[ea] (no|em) (meu )?bolso|desempregad|sem condi|t[ôo] (dura|liso|lisa|apertad)|sem grana";

/**
 * O aperto dito de outro jeito ("estou sem trabalhar", "não tô tendo o dinheiro"). Vale só para a trava do dia da oferta
 * proativa: fora de `SEM_DINHEIRO_PADRAO` porque aquele também libera desconto na conversa. Medido em 28/12/2026.
 */
export const SEM_DINHEIRO_HOJE_PADRAO = `${SEM_DINHEIRO_PADRAO}|sem (trabalh|emprego|servi[çc]o|faxina|renda)|sem (um|nenhum) (real|tost[ãa]o|centavo)|n[ãa]o (tem|t[ôo] tendo|tou tendo|estou tendo) (o |esse |mais |tanto )?(dinheiro|grana|condi)|n[ãa]o (t[ôo]|tou|estou) trabalhando|eu n[ãa]o trabalho|n[ãa]o recebi (ainda )?(o |meu )?(sal[áa]rio|pagamento)`;

/** Recusa dita com todas as letras, além do detector de recusa (`ehRecusaDaOferta`). */
export const RECUSA_PADRAO = "n[ãa]o quero mais|n[ãa]o tenho interesse|agora n[ãa]o|fica pra (outra|depois)";

/**
 * Lê `followup.oferta_proativa` da versão publicada. `null` = desligada, ausente ou shape inválido — nos três
 * casos ninguém recebe oferta: contato proativo só com configuração legível.
 */
export function lerOfertaProativa(followup: unknown): OfertaProativa | null {
  if (typeof followup !== "object" || followup === null) return null;
  const lida = ofertaProativaSchema.safeParse((followup as { oferta_proativa?: unknown }).oferta_proativa);
  return lida.success && lida.data.enabled ? lida.data : null;
}
