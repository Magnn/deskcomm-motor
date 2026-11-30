/**
 * Saúde do número oficial pela Meta, com as respostas REAIS de 30/11/2026: responder ao GET não é estar no ar (3056
 * banido seguia "conectado"), e "BLOCKED" por forma de pagamento (5617/7336) não é número fora do ar.
 */
import { describe, expect, it } from "vitest";

import { saudeDoNumeroNaMeta } from "./meta-cloud";

const SIP = { entity_type: "APP", can_send_message: "AVAILABLE", errors: [{ error_code: 138025, error_description: "SIP" }] };

describe("saudeDoNumeroNaMeta", () => {
  it("⭐ conta banida (3056: status BANNED, 141014) é FAILED, com o motivo da Meta", () => {
    const r = saudeDoNumeroNaMeta({
      quality_rating: "GREEN",
      status: "BANNED",
      health_status: {
        can_send_message: "BLOCKED",
        entities: [
          { entity_type: "PHONE_NUMBER", can_send_message: "LIMITED", errors: [{ error_code: 138024, error_description: "SIP" }] },
          { entity_type: "WABA", can_send_message: "BLOCKED", errors: [{ error_code: 141014, error_description: "The WABA is banned." }] },
          SIP,
        ],
      },
    });
    expect(r).toEqual({ reachable: true, status: "FAILED", detail: "Bloqueado pela Meta: The WABA is banned." });
  });

  it("⭐ BLOCKED só por forma de pagamento (5617/7336, 141006) segue no ar, com o aviso", () => {
    const r = saudeDoNumeroNaMeta({
      quality_rating: "GREEN",
      status: "CONNECTED",
      health_status: {
        can_send_message: "BLOCKED",
        entities: [
          { entity_type: "WABA", can_send_message: "BLOCKED", errors: [{ error_code: 141006, error_description: "payment method" }] },
          SIP,
        ],
      },
    });
    expect(r).toEqual({ reachable: true, status: "WORKING", detail: "Meta: não inicia conversas (forma de pagamento com erro)" });
  });

  it("qualidade vermelha segue no ar, com o aviso à vista", () => {
    expect(saudeDoNumeroNaMeta({ quality_rating: "RED", status: "CONNECTED", health_status: { can_send_message: "LIMITED" } })).toEqual({
      reachable: true,
      status: "WORKING",
      detail: "Meta: qualidade baixa (vermelha)",
    });
  });

  it("verde, só com erro de chamada por SIP: no ar, sem motivo", () => {
    expect(saudeDoNumeroNaMeta({ quality_rating: "GREEN", status: "CONNECTED", health_status: { can_send_message: "AVAILABLE", entities: [SIP] } })).toEqual({
      reachable: true,
      status: "WORKING",
      detail: null,
    });
  });
});
