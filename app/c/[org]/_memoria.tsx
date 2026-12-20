/**
 * O QUE A GUIA LEMBRA DE VOCÊ, na aba Você (`lib/area-do-cliente/memoria.ts`): o que a guia usa para acompanhá-la, da
 * mesma fonte do turno, com o botão de esquecer. Desenho de servidor; só o botão é do navegador.
 */
import type { CeuDoNascimento } from "@/lib/area-do-cliente/ceu";
import { lerCartas } from "@/lib/area-do-cliente/leituras";
import type { MemoriaDaGuia } from "@/lib/area-do-cliente/memoria";
import { nadaGuardado } from "@/lib/area-do-cliente/memoria";
import { NOME_DO_QUIZ } from "@/lib/agent-engine/agent/area-do-cliente-block";

import { type TextosDaArea } from "./_client";
import { BotaoEsquecer, type TextosDoEsquecer } from "./_esquecer";
import { CARTAO, DETALHE, SERIF, SOBRETITULO, TEXTO_SUAVE } from "./_tema";

export function MemoriaDaGuiaNaArea(p: {
  slug: string;
  m: MemoriaDaGuia;
  guia: string;
  /** O céu do nascimento e o tema do foco já traduzidos (os mesmos da entrada). */
  ceu: string | null;
  foco: string | null;
  t: (s: string) => string;
  tx: TextosDaArea;
  tag: string;
  fuso: string;
}) {
  const { m, t } = p;
  const dia = (iso: string) => new Intl.DateTimeFormat(p.tag, { timeZone: p.fuso, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));
  const te: TextosDoEsquecer = { certeza: t("Tem certeza? Isto não volta."), sim: t("Sim, esquecer"), cancelar: t("Cancelar"), pronto: t("Pronto, esquecido.") };
  const linha = "border-t border-white/10 pt-3";
  const vivido = [
    ...m.leituras.map((l) => {
      const cartas = lerCartas(l.cartas).map((c) => t(c.nome)).join(", ");
      return { quando: l.quando, texto: `“${l.pergunta.trim()}”${cartas ? ` — ${cartas}` : ""}` };
    }),
    ...(m.mao ? [{ quando: m.mao.quando, texto: t("Leitura da mão") }] : []),
    ...m.quizzes.map((q) => ({ quando: q.quando, texto: t(NOME_DO_QUIZ[q.tipo] ?? q.tipo) })),
    ...m.sinastrias.map((s) => ({ quando: s.quando, texto: t("Sinastria com {nome}").replace("{nome}", s.nomeDele.trim()) })),
  ].sort((a, b) => b.quando.localeCompare(a.quando));

  return (
    <section className={CARTAO} data-testid="area-memoria">
      <p className={SOBRETITULO}>✦ {t("O que {guia} lembra de você").replace("{guia}", p.guia)}</p>
      <p className={`mt-2 ${TEXTO_SUAVE}`}>{t("Tudo o que ela usa para te acompanhar está aqui, e você pode pedir para esquecer. O seu diário ela nunca lê.")}</p>

      {nadaGuardado(m) ? (
        <p className={`mt-4 ${DETALHE}`}>{t("Ainda não há nada guardado sobre você.")}</p>
      ) : (
        <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-[#efe7f7]">
          {p.ceu || p.foco || m.oQuePesa?.trim() ? (
            <div className={linha}>
              <p className={`${SERIF} text-[18px]`}>{t("O que você contou")}</p>
              {p.ceu ? (
                <p className="mt-1">
                  <span className={DETALHE}>{t("Céu de nascimento")}: </span>
                  {p.ceu}
                </p>
              ) : null}
              {p.foco ? (
                <p className="mt-1">
                  <span className={DETALHE}>{t("O que pede cuidado")}: </span>
                  {p.foco}
                </p>
              ) : null}
              {m.oQuePesa?.trim() ? (
                <div className="mt-1" data-testid="area-memoria-o-que-pesa">
                  <p>
                    <span className={DETALHE}>{t("O que está pesando")}: </span>“{m.oQuePesa.trim()}”
                  </p>
                  <BotaoEsquecer slug={p.slug} oQue="o_que_pesa" rotulo={t("Esquecer")} te={te} tx={p.tx} />
                </div>
              ) : null}
            </div>
          ) : null}

          {vivido.length > 0 ? (
            <div className={linha}>
              <p className={`${SERIF} text-[18px]`}>{t("O que vocês viveram aqui")}</p>
              <ul className="mt-1 space-y-1">
                {vivido.map((v, i) => (
                  <li key={`${v.quando}-${i}`}>
                    <span className={DETALHE}>{dia(v.quando)} · </span>
                    {v.texto}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {m.sinais > 0 ? (
            <div className={linha} data-testid="area-memoria-sinais">
              <p>{t("Sinais que você marcou nos últimos 30 dias: {n}").replace("{n}", String(m.sinais))}</p>
              <BotaoEsquecer slug={p.slug} oQue="sinais" rotulo={t("Esquecer os sinais")} te={te} tx={p.tx} />
            </div>
          ) : null}

          {m.anotacoes > 0 || m.resumo ? (
            <div className={linha} data-testid="area-memoria-conversa">
              <p className={`${SERIF} text-[18px]`}>{t("Da conversa")}</p>
              <p className={`mt-1 ${TEXTO_SUAVE}`}>
                {t("Ela guarda anotações e um resumo do que você contou, para você não precisar repetir. As mensagens trocadas continuam na conversa.")}
              </p>
              <BotaoEsquecer slug={p.slug} oQue="conversa" rotulo={t("Esquecer o que contei na conversa")} te={te} tx={p.tx} />
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

/** O céu do nascimento numa linha, nos textos da entrada. Puro. */
export function ceuNumaLinha(ceu: CeuDoNascimento | null, tp: { solEm: string; luaEm: string; ou: string }): string | null {
  if (!ceu) return null;
  return `☉ ${tp.solEm} ${ceu.sol} · ☾ ${tp.luaEm} ${ceu.lua}${ceu.luaOutra ? ` ${tp.ou} ${ceu.luaOutra}` : ""}`;
}
