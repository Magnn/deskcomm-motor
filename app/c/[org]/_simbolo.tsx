/**
 * O símbolo da área (marca de 20/12/2026): o selo de cera que lacra a carta, com a lua minguante dentro, o que
 * ainda vai se revelar. É o mesmo desenho do ícone do app (`icone/route.tsx`). Sem a letra, para ler em 24 px.
 */
import * as React from "react";

/** A borda irregular do selo, num quadrado de 200. */
export const BORDA_DO_SELO =
  "M100 8c14 0 18 9 30 13s22-1 29 10 2 20 8 31 16 15 15 28-11 16-12 29 6 22-3 32-19 6-29 13-14 18-28 19-18-8-31-10-23 4-31-6-4-20-11-30-18-12-19-26 9-18 9-31-8-22 1-32 20-5 30-13S86 8 100 8z";
/** A lua minguante dentro do selo. */
export const LUA_DO_SELO = "M92 64a30 30 0 1 0 28 46 24 24 0 1 1-28-46z";

export function SimboloDaArea({ className }: { className?: string }) {
  const cera = React.useId();
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden="true">
      <defs>
        <radialGradient id={cera} cx=".38" cy=".32" r=".8">
          <stop offset="0" stopColor="#c2463b" />
          <stop offset=".55" stopColor="#8e2a23" />
          <stop offset="1" stopColor="#5b1712" />
        </radialGradient>
      </defs>
      <path d={BORDA_DO_SELO} fill={`url(#${cera})`} />
      <circle cx="100" cy="102" r="60" fill="#8e2a23" stroke="#5b1712" strokeWidth="4" />
      <path d={LUA_DO_SELO} fill="#e7a08f" opacity=".8" />
    </svg>
  );
}
