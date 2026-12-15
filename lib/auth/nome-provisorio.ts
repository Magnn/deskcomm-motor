/** O nome que a instalação grava para o dono até ele dizer o seu (`scripts/bootstrap-owner.ts`). Não é nome de ninguém. */
export const NOME_PROVISORIO_DO_DONO = "Dono";

/** O primeiro nome para cumprimentar a pessoa. `null` = sem nome próprio ainda (vazio ou o provisório). Pura. */
export function primeiroNomeParaCumprimentar(nomeCompleto: string | null | undefined): string | null {
  const nome = nomeCompleto?.trim();
  if (!nome || nome === NOME_PROVISORIO_DO_DONO) return null;
  return nome.split(/\s+/)[0] ?? null;
}
