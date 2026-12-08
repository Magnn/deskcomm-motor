/**
 * A entrada do calendário: o corpo que a tela manda e a conferência contra as contas DESTA organização. Pura.
 */
import { z } from "zod";

import { FORMATOS, problemaDaPublicacao } from "./regras";

/** `<org>/<uuid>.<jpg|jpeg|png|mp4|mov>` — o caminho que `api/v1/publicacoes/midia` devolve. */
const caminhoDaMidia = z
  .string()
  .trim()
  .regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpe?g|png|mp4|mov)$/, "mídia inválida");

export const corpoDaPublicacao = z.object({
  texto: z.string().max(5000).default(""),
  formato: z.enum(FORMATOS),
  midia: z.object({ caminho: caminhoDaMidia, tipo: z.enum(["imagem", "video"]), mime: z.string().max(60) }).nullable().default(null),
  contas: z.array(z.string().uuid()).min(1, "Escolha pelo menos uma conta.").max(10),
  agendado_para: z.string().datetime({ offset: true }),
});
export type CorpoDaPublicacao = z.infer<typeof corpoDaPublicacao>;

/** O que impede gravar, conferido contra as contas conectadas e o dono da mídia. `null` = pode. */
export function validarContra(c: CorpoDaPublicacao, contas: readonly { id: string; rede: "facebook" | "instagram" }[], orgId: string): string | null {
  const escolhidas = c.contas.map((id) => contas.find((x) => x.id === id));
  if (escolhidas.some((x) => !x)) return "Uma das contas não está conectada nesta empresa.";
  if (c.midia && !c.midia.caminho.startsWith(`${orgId}/`)) return "Mídia de outra empresa.";
  return problemaDaPublicacao({
    formato: c.formato,
    texto: c.texto,
    midia: c.midia ? { tipo: c.midia.tipo, mime: c.midia.mime } : null,
    redes: [...new Set(escolhidas.map((x) => x!.rede))],
  });
}
