/**
 * ENTREGA DO TRABALHO NO APP (19/12/2026): o trabalho que tem etapas cadastradas na área (`area_servicos.etapas`)
 * é entregue LÁ — o passo a passo de cada noite, o botão "Fiz esta etapa" e a linha do tempo. Na conversa, a
 * agente segue fazendo as perguntas da personalização e dá a etapa em poucas frases pessoais; o passo a passo
 * completo vai pelo link do app (a marca `[[AREA_DO_CLIENTE]]`, trocada pelo código em `linkDaAreaNoLugarDaMarca`).
 *
 * Por quê: no WhatsApp a noite se perde entre mensagens e nada fica guardado; no app ela volta todo dia para
 * marcar a etapa, e é lá que estão a carta do dia, a conversa e a próxima compra. Trabalho sem etapas no app
 * (ou área desligada) continua inteiro na conversa, como antes.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { lerConfigDaArea } from "./config";
import { chavesDoProduto } from "./dados";
import { lerEtapas } from "./etapas";
import { MARCA_DA_AREA } from "./link-na-conversa";
import { slugDoProduto } from "@/lib/preco/pos-venda";

/** Quantas etapas o trabalho `nome` tem no app desta empresa; 0 = entrega na conversa. Nunca lança. */
export async function etapasDoTrabalhoNoApp(admin: SupabaseClient, organizationId: string, nome: string): Promise<number> {
  try {
    const [{ data: org }, { data: servicos }] = await Promise.all([
      admin.from("organizations").select("settings").eq("id", organizationId).maybeSingle(),
      admin.from("area_servicos").select("nome, etapas").eq("organization_id", organizationId).limit(100),
    ]);
    if (!lerConfigDaArea((org as { settings?: unknown } | null)?.settings).ativo) return 0;
    const chaves = new Set(chavesDoProduto(nome));
    const sv = ((servicos ?? []) as Array<{ nome: string; etapas: unknown }>).find((s) => chaves.has(slugDoProduto(s.nome)));
    return sv ? lerEtapas(sv.etapas).length : 0;
  } catch {
    return 0;
  }
}

/** O bloco do turno de entrega quando o trabalho mora no app. Vai DEPOIS do material de entrega e vence a parte (3) dele. */
export function blocoDaEntregaPeloApp(nome: string, etapas: number, comRestante = false): string {
  return [
    "",
    "",
    `ENTREGA PELO APP: "${nome}" tem as ${etapas} etapas no app dela, com o passo a passo de cada uma e o botão pra marcar quando fizer.`,
    `- As perguntas da personalização (com quem mora, vela, tempo à noite) continuam aqui, uma por mensagem.`,
    `- Na hora de entregar uma etapa: diga em 2 ou 3 frases, com o que ela te contou, o que ela vai fazer hoje e por quê. NÃO escreva o passo a passo inteiro na conversa.`,
    `- Termine essa mensagem com esta frase, exatamente com a marca (o sistema troca pelo link pessoal dela): "O passo a passo completo está no seu app, e lá tem o botão pra você marcar quando fizer: ${MARCA_DA_AREA}"`,
    `- Use a marca só na mensagem que entrega uma etapa, uma vez.`,
    comRestante
      ? `- No app ela vê só a primeira etapa aberta; as outras abrem quando o restante for pago (siga o bloco da entrada abaixo).`
      : `- Quando ela disser que fez, acolha e diga que a próxima já está lá no app quando chegar a hora.`,
  ].join("\n");
}
