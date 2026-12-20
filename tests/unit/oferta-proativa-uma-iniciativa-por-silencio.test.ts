/**
 * UMA INICIATIVA POR SILÊNCIO — o compromisso dado à Meta.
 *
 * No pedido de análise da BM (07/12/2026) a empresa se comprometeu com "no máximo um lembrete por conversa
 * para quem não responde". A oferta proativa só olhava a oferta anterior e um relógio de 6 h: o lembrete saía
 * 15 min depois do silêncio e, 6 h depois, a oferta chegava como 2ª mensagem a quem não respondeu.
 * Medido 17–20/12/2026: 232 de 572 ofertas foram assim, com dois números em qualidade vermelha.
 *
 * A consulta de candidatas tem de recusar quem já recebeu QUALQUER retorno automático (followup_turn)
 * depois da última fala — não só a oferta.
 */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const fonte = readFileSync("lib/agent-engine/edge/crm/oferta-proativa.ts", "utf8");
const consulta = fonte.slice(fonte.indexOf("export const CONSULTA_DE_CANDIDATAS"), fonte.indexOf("export interface ResultadoDaOferta"));

describe("oferta proativa: uma iniciativa por silêncio", () => {
  it("⭐ recusa quem recebeu qualquer retorno automático depois da última fala", () => {
    expect(consulta).toMatch(/q\.kind = 'followup_turn' and q\.created_at > v\.last_inbound_at/);
  });

  it("a regra antiga, só da oferta anterior, não é mais a única barreira", () => {
    expect(consulta).not.toMatch(/q\.payload \? '\$\{CHAVE_DA_OFERTA\}' and q\.created_at > v\.last_inbound_at/);
  });
});
