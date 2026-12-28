/**
 * O ESTÚDIO DE CRIATIVOS: briefing + voz do cliente + vencedores → ângulos prontos (copy da Meta, ganchos, roteiro de
 * vídeo cena a cena, carrossel de 6 telas), cada um já passado pelo fiscal da Meta.
 *
 * Vale para qualquer mercado: o que muda de uma empresa para outra entra pelos dados dela (o que os clientes dizem, o
 * que vendeu), nunca por texto fixo de nicho aqui. O modelo é o mesmo que o agente da organização usa
 * (`resolverModeloDoAgente`), então nenhuma chave nova.
 *
 * LAÇO DE RETORNO: o ângulo que sair com bloqueio do fiscal é devolvido UMA vez ao modelo para reescrever; o que
 * ainda sobrar aparece marcado na tela. Vencedor de amanhã é quem trouxer receita hoje (`fontes.ts`), não quem a
 * pessoa marcar.
 */
import { generateObject } from "ai";
import { z } from "zod";

import { buildModel } from "@/lib/ai/runtime/agent";
import { licoesDosPosts } from "@/lib/publicacoes/numeros";
import { resolverModeloDoAgente } from "@/lib/rascunho-ia/gerar";
import type { createAdminClient } from "@/lib/supabase/admin";

import { blocoDoConcorrente, dissecacaoSchema, trechosCopiados } from "./concorrente";
import { type Achado, fiscalizar, regrasParaOPrompt } from "./fiscal";
import { IDS_DOS_GATILHOS, gatilhosParaOPrompt } from "./gatilhos";
import { aprendizados, licoesDoRaioX, type Vencedor, type VozDoCliente, vencedores, vozDoCliente } from "./fontes";

type Admin = ReturnType<typeof createAdminClient>;

export const OBJETIVOS = ["venda", "conversa", "recompra"] as const;
export const NIVEIS_DE_CONSCIENCIA = ["inconsciente", "consciente_do_problema", "consciente_da_solucao", "consciente_do_produto", "pronto_para_comprar"] as const;
export const BOTOES = ["Enviar mensagem", "Saiba mais", "Comprar agora", "Cadastre-se", "Fale conosco"] as const;

export const briefingSchema = z.object({
  produto: z.string().trim().min(3, "Diga o que você vende.").max(600),
  preco: z.string().trim().max(80).optional(),
  publico: z.string().trim().max(400).optional(),
  objetivo: z.enum(OBJETIVOS).default("venda"),
  quantidade: z.number().int().min(1).max(6).default(4),
  dias: z.number().int().min(7).max(120).default(60),
  /**
   * VARIAR UM CAMPEÃO (18/12/2026): o id do anúncio vencedor. Em vez de ângulos novos, sai uma variação por gatilho com o
   * MESMO corpo e a mesma oferta do campeão — muda o gancho, o título e as primeiras linhas. É a alavanca de maior impacto
   * no custo por conversa (o gancho decide quem para de rolar a tela) sem jogar fora o que já vende.
   */
  variar: z.string().regex(/^\d{5,30}$/).optional(),
  /** A ESTRUTURA de um anúncio de concorrente (`lib/criativos/concorrente.ts`): o gerador usa a forma, nunca o texto. */
  concorrente: dissecacaoSchema.optional(),
});
export type Briefing = z.infer<typeof briefingSchema>;

const anguloSchema = z.object({
  nome: z.string().describe("Nome curto do ângulo, 2 a 4 palavras"),
  gatilho: z.enum(IDS_DOS_GATILHOS).describe("O gatilho PRINCIPAL deste ângulo (um id da lista de gatilhos)"),
  ideia_central: z.string().describe("A uma crença que o anúncio instala, numa frase"),
  consciencia: z.enum(NIVEIS_DE_CONSCIENCIA),
  baseado_em: z.string().describe("A fala literal de cliente ou o anúncio vencedor em que este ângulo se apoia"),
  gancho: z.string().describe("Primeira frase / primeiros 3 segundos, até 12 palavras"),
  ganchos_alternativos: z.array(z.string()).min(2).max(4),
  texto_principal: z.string().describe("Texto principal da Meta, 60 a 140 palavras, parágrafos curtos"),
  titulo: z.string().describe("Título da Meta, até 40 caracteres"),
  descricao: z.string().describe("Descrição da Meta, até 30 caracteres"),
  botao: z.enum(BOTOES),
  roteiro_video: z
    .array(
      z.object({
        fala: z.string().describe("Frase falada pela narração, até 14 palavras"),
        na_tela: z.string().describe("Texto grande ou animação que aparece junto"),
        imagem: z.string().describe("O que se vê: pessoa falando, produto, cena"),
        busca_do_video: z
          .string()
          .describe("Busca em INGLÊS para um vídeo de banco que ilustre a cena: 3 a 5 palavras concretas e filmáveis; gente parecida com o público"),
      }),
    )
    .min(4)
    .max(10),
  carrossel: z.array(z.object({ titulo: z.string(), texto: z.string() })).length(6),
  por_que_funciona: z.string(),
});

const saidaSchema = z.object({
  voz: z.object({
    dores: z.array(z.string()).max(8),
    desejos: z.array(z.string()).max(8),
    objecoes: z.array(z.string()).max(8),
    gatilhos_de_compra: z.array(z.string()).max(8),
    frases_literais: z.array(z.string()).max(12).describe("Frases EXATAS de clientes, copiadas sem mudar uma palavra"),
  }),
  angulos: z.array(anguloSchema).min(1).max(6),
});

export type Angulo = z.infer<typeof anguloSchema> & { fiscal: Achado[] };
export interface ResultadoDoEstudio {
  voz: z.infer<typeof saidaSchema>["voz"];
  angulos: Angulo[];
  fontes: { falasDeQuemComprou: number; falasDeQuemNaoComprou: number; vencedores: Vencedor[]; raiosX?: number };
}

const SISTEMA = `Você é um redator de resposta direta sênior que escreve anúncios para Facebook e Instagram de QUALQUER mercado.
Seu diferencial: você escreve com as PALAVRAS DOS CLIENTES REAIS desta empresa, tiradas das conversas, e parte do que JÁ VENDEU.

Método:
1. Leia as falas de quem comprou (o que faz pagar) e de quem não comprou (o que trava). Extraia dores, desejos, objeções e gatilhos de compra. Copie frases literais fortes sem mudar uma palavra.
2. Cada ângulo instala UMA crença central e mira um nível de consciência diferente; não repita a mesma ideia com outras palavras.
3. O gancho nasce de uma fala real ou de um anúncio vencedor (diga qual em "baseado_em"). Prefira gancho de DESEJO (o resultado que a pessoa quer + quem vive isso) a gancho de INFORMAÇÃO ("3 dicas de…", "o segredo de…"): informação junta curioso que não compra. No vídeo, o gancho é a primeira coisa falada E escrita na tela, nos 2 primeiros segundos: é onde a maior parte das pessoas sai.
4. Escreva como a pessoa fala, frases curtas, sem jargão de marketing, sem emoji em excesso, em português do Brasil.
5. Roteiro de vídeo: 20 a 40 segundos, cada cena com a fala, o texto/animação na tela e a imagem. Carrossel: gancho → problema → aperto → solução → prova → chamada.

GATILHOS (cada ângulo usa UM gatilho principal, declarado em "gatilho", e cada ângulo um gatilho DIFERENTE; respeite o limite de cada um — persuasão que mente ou assusta derruba a conta e a confiança):
${gatilhosParaOPrompt()}
A persuasão boa não aparece: a pessoa se reconhece na primeira linha, sente o desejo pela cena concreta e chega à conversa por vontade própria. Nada de "compre já", urgência falsa ou adjetivo de vendedor.

REGRAS DA META (anúncio que quebra estas derruba a conta inteira):
${regrasParaOPrompt()}
Nunca use dado pessoal de cliente (nome, cidade, telefone) no anúncio; frase literal é de voz, não de identidade.
Nunca invente característica, formato de entrega, bônus, prazo ou oferta que não esteja no briefing ou num anúncio vencedor: o atendimento promete exatamente o que o anúncio disse.
Fala de cliente inspira o texto, mas NUNCA aparece no anúncio como depoimento ou citação: depoimento precisa de autorização de quem falou.`;

/** O bloco do modo VARIAR: o campeão inteiro e a regra de só trocar o começo. Vazio sem campeão. Pura. */
export function blocoDaVariacao(campeao: Vencedor | null, quantidade: number): string {
  if (!campeao?.texto) return "";
  return [
    "",
    "MODO VARIAR UM CAMPEÃO — NÃO crie ângulos novos.",
    `O anúncio abaixo já trouxe R$ ${(campeao.receitaCents / 100).toFixed(0)} de ${campeao.compradores} compradores. Escreva ${quantidade} variações dele:`,
    "- MANTENHA a oferta, a promessa e o corpo do texto (do 3º parágrafo em diante, quase igual).",
    "- TROQUE o gancho (primeira frase), as duas primeiras linhas e o título. Cada variação com um gatilho principal DIFERENTE.",
    "- \"baseado_em\" = o campeão; \"nome\" = o gatilho usado em 2 a 4 palavras.",
    `Título do campeão: ${campeao.titulo ?? "-"}`,
    `Texto do campeão:\n${campeao.texto}`,
  ].join("\n");
}

export function contexto(b: Briefing, voz: VozDoCliente, venc: Vencedor[], licoes: readonly string[] = [], raiosX: readonly string[] = [], organico: readonly string[] = []): string {
  const lista = (xs: string[]) => (xs.length ? xs.map((x) => `- ${x}`).join("\n") : "(nenhuma no período)");
  const vencedoresTxt = venc.length
    ? venc.map((v, i) => `${i + 1}. R$ ${(v.receitaCents / 100).toFixed(0)} de ${v.compradores} compradores (${v.contatos} contatos)\nTítulo: ${v.titulo ?? "-"}\nTexto: ${v.texto ?? "-"}`).join("\n\n")
    : "(nenhum anúncio com venda atribuída no período)";
  return [
    `O QUE A EMPRESA VENDE: ${b.produto}`,
    b.preco ? `PREÇO: ${b.preco}` : "",
    b.publico ? `PÚBLICO: ${b.publico}` : "",
    `OBJETIVO DO ANÚNCIO: ${b.objetivo === "conversa" ? "abrir conversa no WhatsApp/Direct" : b.objetivo === "recompra" ? "trazer de volta quem já comprou" : "vender"}`,
    `QUANTOS ÂNGULOS: ${b.quantidade}`,
    "",
    "ANÚNCIOS QUE JÁ TROUXERAM RECEITA (a copy que estava no ar):",
    vencedoresTxt,
    "",
    "FALAS DE QUEM COMPROU:",
    lista(voz.compraram),
    "",
    "FALAS DE QUEM CONVERSOU E NÃO COMPROU:",
    lista(voz.naoCompraram),
    ...(licoes.length
      ? ["", "O QUE OS TESTES DESTA CONTA JÁ ENSINARAM (receita real; não repita ângulo que perdeu, aprofunde o que venceu):", lista([...licoes])]
      : []),
    ...(raiosX.length
      ? [
          "",
          "O QUE O RAIO-X DOS VÍDEOS DESTA CONTA MOSTROU (onde as pessoas saíram e por quê; o gancho e as 2 primeiras cenas do roteiro NÃO repetem esse erro):",
          lista([...raiosX]),
        ]
      : []),
    ...(organico.length
      ? ["", "O QUE OS POSTS SEM ANÚNCIO DESTA CONTA MOSTRARAM (indício de alcance, não de venda; na dúvida, vale o que vendeu):", lista([...organico])]
      : []),
    blocoDaVariacao(b.variar ? (venc.find((v) => v.anuncio === b.variar) ?? null) : null, b.quantidade),
    b.concorrente ? blocoDoConcorrente(b.concorrente) : "",
  ].join("\n");
}

const textosDoAngulo = (a: z.infer<typeof anguloSchema>): string =>
  [a.gancho, ...a.ganchos_alternativos, a.texto_principal, a.titulo, a.descricao, ...a.roteiro_video.map((c) => `${c.fala} ${c.na_tela}`), ...a.carrossel.map((t) => `${t.titulo} ${t.texto}`)].join("\n");

/** O fiscal da Meta e, quando há concorrente no briefing, a trava contra cópia. Pura. */
export function conferir(a: z.infer<typeof anguloSchema>, b: Pick<Briefing, "concorrente">): Achado[] {
  const t = textosDoAngulo(a);
  return [...fiscalizar(t), ...(b.concorrente ? trechosCopiados(t, b.concorrente) : [])];
}

export type ResultadoDaGeracao = { ok: true; resultado: ResultadoDoEstudio } | { ok: false; codigo: string };

export async function gerarCriativos(admin: Admin, organizationId: string, b: Briefing): Promise<ResultadoDaGeracao> {
  const { data: versao } = await admin
    .from("ai_agent_versions")
    .select("agent_id")
    .eq("organization_id", organizationId)
    .not("provider", "is", null)
    .not("model", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const agentId = (versao as { agent_id: string } | null)?.agent_id;
  if (!agentId) return { ok: false, codigo: "agente_sem_modelo" };
  const cerebro = await resolverModeloDoAgente(admin, { agentId, organizationId });
  if (!cerebro.ok) return { ok: false, codigo: cerebro.codigo };

  const [voz, venc, licoes, raiosX, organico] = await Promise.all([
    vozDoCliente(admin, organizationId, b.dias),
    vencedores(admin, organizationId, b.dias),
    aprendizados(admin, organizationId),
    licoesDoRaioX(admin, organizationId),
    licoesDosPosts(admin, organizationId),
  ]);
  if (b.variar && !venc.some((v) => v.anuncio === b.variar && v.texto)) return { ok: false, codigo: "campeao_nao_encontrado" };
  const model = buildModel(cerebro.provider, cerebro.apiKey, cerebro.model);
  // Medido no 1º teste real (14/12/2026): a mesma chamada falhou uma vez e passou na seguinte. Uma nova tentativa.
  const pedir = async (prompt: string) => {
    const uma = async () => (await generateObject({ model, schema: saidaSchema, system: SISTEMA, prompt, temperature: 0.8, maxOutputTokens: 16000 })).object;
    try {
      return await uma();
    } catch {
      return await uma();
    }
  };

  let saida;
  try {
    saida = await pedir(contexto(b, voz, venc, licoes, raiosX, organico));
    const reprovados = saida.angulos
      .map((a, i) => ({ i, achados: conferir(a, b).filter((x) => x.gravidade === "bloqueia") }))
      .filter((r) => r.achados.length > 0);
    if (reprovados.length > 0) {
      const motivo = reprovados.map((r) => `Ângulo ${r.i + 1} ("${saida!.angulos[r.i]!.nome}"): ${r.achados.map((a) => `"${a.trecho}" — ${a.porque}`).join("; ")}`).join("\n");
      const refeita = await pedir(
        `${contexto(b, voz, venc, licoes, raiosX, organico)}\n\nVERSÃO ANTERIOR (reprovada pelo fiscal):\n${JSON.stringify(saida.angulos)}\n\nO FISCAL REPROVOU (regra da Meta ou cópia do concorrente):\n${motivo}\n\nDevolva todos os ângulos de novo, mantendo os aprovados e reescrevendo os reprovados sem esses trechos.`,
      );
      saida = refeita;
    }
  } catch {
    return { ok: false, codigo: "geracao_falhou" };
  }

  return {
    ok: true,
    resultado: {
      voz: saida.voz,
      angulos: saida.angulos.map((a) => ({ ...a, fiscal: conferir(a, b) })),
      fontes: { falasDeQuemComprou: voz.compraram.length, falasDeQuemNaoComprou: voz.naoCompraram.length, vencedores: venc, raiosX: raiosX.length },
    },
  };
}
