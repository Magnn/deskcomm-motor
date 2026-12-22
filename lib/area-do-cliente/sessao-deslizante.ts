import { VALIDADE_DA_SESSAO_DIAS } from "./vocabulario";

/**
 * A SESSÃO DA ÁREA DESLIZA (22/12/2026): quem usa o app não é posto para fora no dia 90.
 *
 * Até aqui a sessão vencia 90 dias depois da entrada, usada ou não, e a volta dependia do link pelo WhatsApp — o
 * número que vai sair do ar. Sem e-mail (10 de 27 que usaram o chat em 14 dias), a cliente ficaria trancada fora.
 * Dois lados, e o banco é a autoridade: `sessaoDoCookie` empurra `expires_at` quando marca o "visto por último";
 * o proxy só reemite o cookie que o navegador já tem, com a mesma validade. Cookie vivo com sessão vencida ou
 * revogada no banco não entra (a página lê o banco), então reemitir não concede nada.
 */
/** O mesmo `FORMA_DO_TOKEN` de `token.ts`, repetido porque aquele arquivo puxa `node:crypto` e este roda no proxy (o teste confere que são iguais). */
export const FORMA_DO_TOKEN_NO_PROXY = /^[A-Za-z0-9_-]{43}$/;

export const SEGUNDOS_DA_SESSAO = VALIDADE_DA_SESSAO_DIAS * 86_400;

/** Só a página da área (`/c/<slug>`): a rota de entrada (`/entrar/<token>`) grava o cookie novo, e a reemissão do velho brigaria com ela. */
export function renovaSessaoNesta(metodo: string, caminho: string): boolean {
  return metodo === "GET" && /^\/c\/[a-z0-9-]+\/?$/.test(caminho);
}

/** Os cookies de sessão da área presentes no pedido (`nomeDoCookieDaArea`: `area_<slug>`). */
export function cookiesDeSessaoDaArea(cookies: readonly { name: string; value: string }[]): { name: string; value: string }[] {
  return cookies.filter((c) => /^area_[a-z0-9_]+$/.test(c.name) && FORMA_DO_TOKEN_NO_PROXY.test(c.value));
}

export function novaValidadeDaSessao(agora: number): string {
  return new Date(agora + SEGUNDOS_DA_SESSAO * 1000).toISOString();
}

/** Renova quando já passou um dia desde a última renovação: no máximo uma escrita por dia por sessão. */
export function deveRenovarASessao(venceEm: number, agora: number): boolean {
  return venceEm - agora < SEGUNDOS_DA_SESSAO * 1000 - 86_400_000;
}
