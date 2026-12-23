/**
 * A aba Catálogo (desenho das vitrines de streaming): no alto, a guia da área em destaque — a conversa é aqui
 * mesmo, na aba Guia, sem WhatsApp; embaixo, uma prateleira com as guias de cada número ativo nas Conexões,
 * cada uma levando ao WhatsApp dela (`lib/area-do-cliente/guias.ts`).
 *
 * Componente de servidor: só recebe dados prontos (nada de função para componente de cliente, ver
 * `tests/unit/area-cliente-sem-funcao-do-servidor.test.ts`).
 */
import type { GuiaDoCatalogo } from "@/lib/area-do-cliente/guias";

import { BotaoIrParaAba } from "./_abas";
import { SERIF, SOBRETITULO } from "./_tema";
import { Prateleira } from "./_vitrine";

export interface TextosDoCatalogo {
  aquiNaArea: string;
  conversarAgora: string;
  maisGuias: string;
  nenhuma: string;
}

function Inicial({ nome, classe }: { nome: string; classe: string }) {
  return (
    <span aria-hidden className={`${SERIF} flex items-center justify-center bg-gradient-to-b from-[#1f4d41] to-[#0f231e] text-[#e7d9b8] ${classe}`}>
      {nome.replace(/^\+/, "").charAt(0).toLocaleUpperCase("pt-BR")}
    </span>
  );
}

export function CatalogoDeGuias({
  guia,
  guias,
  cor,
  tc,
}: {
  /** A guia da área (`config.guia`); `null` quando o chat da área está fechado. */
  guia: { nome: string; foto: string | null } | null;
  guias: GuiaDoCatalogo[];
  cor: string;
  tc: TextosDoCatalogo;
}) {
  return (
    <div className="space-y-7" data-testid="area-catalogo">
      {guia ? (
        <BotaoIrParaAba
          aba="conversa"
          className="group relative block aspect-[4/5] w-full overflow-hidden rounded-3xl border border-[#e7d9b8]/25 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.95)] sm:aspect-[16/10]"
        >
          {guia.foto ? (
            <img src={guia.foto} alt="" loading="lazy" className="absolute inset-0 size-full object-cover object-top transition duration-700 group-hover:scale-[1.03] motion-reduce:transition-none" />
          ) : (
            <Inicial nome={guia.nome} classe="absolute inset-0 text-[120px]" />
          )}
          <span className="absolute inset-0 bg-gradient-to-t from-[#072019] via-[#072019]/55 to-transparent" />
          <span className="absolute inset-x-0 bottom-0 block p-5">
            <span className={SOBRETITULO}>{tc.aquiNaArea}</span>
            <span className={`${SERIF} mt-1 block text-[36px] leading-none text-[#fff7e3]`}>{guia.nome}</span>
            <span
              className="mt-4 inline-flex min-h-11 items-center rounded-full px-6 text-[15px] font-semibold text-[#0f231e]"
              style={{ background: cor }}
              data-testid="area-catalogo-conversar"
            >
              {tc.conversarAgora}
            </span>
          </span>
        </BotaoIrParaAba>
      ) : null}

      {guias.length > 0 ? (
        <Prateleira titulo={tc.maisGuias} testId="area-catalogo-whatsapp">
          {guias.map((g) => (
            <a
              key={g.link}
              href={g.link}
              target="_blank"
              rel="noopener noreferrer"
              className="group relative flex aspect-[2/3] w-[40%] max-w-[176px] shrink-0 snap-start flex-col justify-end overflow-hidden rounded-2xl border border-[#e7d9b8]/20 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.9)] transition active:scale-[0.97] motion-reduce:transition-none"
              data-testid="area-catalogo-guia"
            >
              {g.foto ? (
                <img src={g.foto} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
              ) : (
                <Inicial nome={g.nome} classe="absolute inset-0 text-[64px]" />
              )}
              <span className="absolute left-2 top-2 rounded-full bg-[#25d366] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#0b2e17]">
                WhatsApp
              </span>
              <span className="relative block bg-gradient-to-t from-[#072019] via-[#072019]/85 to-transparent px-3 pb-3 pt-8">
                {g.especialidade ? (
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#e7d9b8]" data-testid="area-guia-especialidade">
                    {g.especialidade}
                  </span>
                ) : null}
                <span className={`${SERIF} line-clamp-2 text-[16px] leading-tight text-[#f6f0e4]`}>{g.nome}</span>
                {g.frase ? <span className="mt-1 line-clamp-3 block text-[11.5px] leading-snug text-[#d9e2d6]">{g.frase}</span> : null}
              </span>
            </a>
          ))}
        </Prateleira>
      ) : !guia ? (
        <p className="text-center text-sm text-[#9db5a6]">{tc.nenhuma}</p>
      ) : null}
    </div>
  );
}
