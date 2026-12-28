/**
 * TODA rota da área do cliente diz quem tem direito a ela — e uma rota nova não nasce aberta sem que alguém escreva
 * por quê.
 *
 * `contextoDaArea` devolve `sessao | null` e cada rota decide sozinha o que fazer sem sessão; o cliente do banco é o
 * de serviço, que ignora RLS. Então o isolamento entre clientes mora só no texto de cada rota. Auditoria de
 * 22/12/2026: as 70 rotas estavam certas, mas nada impedia a 71ª de esquecer. Este arquivo exige uma de três:
 *
 *  1. SESSÃO — recusa sem sessão (`!sessao`) ou age com `sessao.contactId`;
 *  2. SEGREDO DO PEDIDO — o `x-segredo` de 32 bytes que só o navegador que fez o pedido tem;
 *  3. PÚBLICA — está em `PUBLICAS` com o motivo, e tem limite por IP.
 *
 * E rota com `[id]` atendida por sessão tem de usar `sessao.contactId`: o id vem da URL, o dono vem do cookie.
 * Isto é uma cerca de TEXTO: prova que a pergunta foi feita, não que a resposta está certa. A prova do filtro em
 * si fica nos testes de cada rota.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const RAIZ = process.cwd();
const PASTAS = ["app/api/v1/area/publica/[org]", "app/c/[org]"];

/** Rotas abertas de propósito. O motivo é obrigatório: é o que quem revisa lê. */
const PUBLICAS: Record<string, string> = {
  "app/api/v1/area/publica/[org]/codigo/route.ts": "pede o código de entrada por e-mail; não diz se o e-mail existe",
  "app/api/v1/area/publica/[org]/codigo/confirmar/route.ts": "troca o código de 6 dígitos por sessão; 5 tentativas por código",
  "app/api/v1/area/publica/[org]/compras-recentes/route.ts": "prova social da página de venda: só primeiro nome e hora, só das compras da página",
  "app/api/v1/area/publica/[org]/entrada/route.ts": "cria o pedido da entrada do plano; o direito nasce no segredo devolvido",
  "app/api/v1/area/publica/[org]/google/route.ts": "inicia o login com Google (state assinado + nonce no cookie)",
  "app/api/v1/area/publica/[org]/lead/route.ts": "captura de lead da página; não abre sessão",
  "app/api/v1/area/publica/[org]/passo/route.ts": "funil anônimo do quiz (passo visto), sem dado de contato",
  "app/api/v1/area/publica/[org]/presente/[codigo]/route.ts": "quem ganhou o presente pergunta; o código de 24 bytes é o direito",
  "app/api/v1/area/publica/[org]/quiz/[tipo]/route.ts": "cria o pedido do quiz; o direito nasce no segredo devolvido",
  "app/api/v1/area/publica/[org]/sair/route.ts": "descadastro do e-mail de recuperação do quiz: a chave do link da visita é o direito; GET só confirma",
  "app/api/v1/area/publica/[org]/sinastria/route.ts": "cria o pedido da sinastria; o direito nasce no segredo devolvido",
  "app/c/[org]/entrar/[token]/route.ts": "o convite: token de 32 bytes, guardado só como hash, com validade",
  "app/c/[org]/indica/[codigo]/route.ts": "link de indicação: leva ao WhatsApp, não abre sessão",
  "app/c/[org]/manifest/route.ts": "manifesto do PWA: só nome e cores da área",
};
/** Públicas que não precisam de limite: não tocam dado nem custo. */
const SEM_LIMITE = new Set(["app/c/[org]/manifest/route.ts"]);

const SESSAO = /!sessao\b|sessao\.contactId/;
const SEGREDO = /x-segredo|responderEntradaPelaCompra|responderNarracaoDoPedido/;
const LIMITE = /dentroDoLimite|checkRateLimit/;

function rotas(pasta: string): string[] {
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) return rotas(caminho);
    return nome === "route.ts" ? [relative(RAIZ, caminho).replaceAll("\\", "/")] : [];
  });
}

const TODAS = PASTAS.flatMap((p) => rotas(join(RAIZ, p)));
const texto = (rota: string) => readFileSync(join(RAIZ, rota), "utf8");

describe("rotas da área do cliente", () => {
  it("acha as rotas (a varredura não está cega)", () => {
    expect(TODAS.length).toBeGreaterThan(60);
  });

  it.each(TODAS)("%s diz quem tem direito a ela", (rota) => {
    const t = texto(rota);
    const temDono = SESSAO.test(t) || SEGREDO.test(t) || rota in PUBLICAS;
    expect(temDono, `${rota} não checa sessão nem segredo e não está em PUBLICAS (com o motivo)`).toBe(true);
  });

  it.each(Object.keys(PUBLICAS))("%s (pública) existe e tem limite por IP", (rota) => {
    expect(TODAS, `${rota} saiu do disco: tire-a de PUBLICAS`).toContain(rota);
    if (!SEM_LIMITE.has(rota)) expect(LIMITE.test(texto(rota)), `${rota} é pública e não tem limite`).toBe(true);
  });

  it.each(TODAS.filter((r) => r.includes("[id]") && !SEGREDO.test(texto(r))))("%s filtra pelo dono do cookie", (rota) => {
    expect(texto(rota)).toContain("sessao.contactId");
  });
});
