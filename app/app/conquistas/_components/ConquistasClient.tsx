"use client";
/**
 * A tela de Conquistas: a vitrine (a placa escolhida, emoldurada), a parede (as nove placas, crescendo a
 * cada degrau) e, para quem já conquistou, a arte de Stories e o certificado gerados de verdade
 * (`/api/v1/conquistas/[chave]/imagem`). O momento da conquista toca sozinho na primeira visita depois de
 * um degrau novo — o "já vi" mora no navegador, e sem ele a tela só deixa de tocar a festa.
 */
import { useEffect, useMemo, useState, type CSSProperties } from "react";

import { useT } from "@/hooks/i18n/useT";
import { NIVEIS, type Nivel, type TipoDoPremio } from "@/lib/conquistas/niveis";

const MOLDURAS: Record<Nivel["material"]["moldura"], string> = {
  preta: "linear-gradient(145deg,#3a3940,#111015 48%,#2a2930 70%,#0c0b0f)",
  dourada: "linear-gradient(145deg,#f6e3a0,#a27a26 38%,#eccd74 58%,#7d5b16 82%,#c9a24a)",
  prateada: "linear-gradient(145deg,#f4f6f9,#8c95a2 40%,#e3e7ec 58%,#68707c 84%,#b8bfc8)",
  rose: "linear-gradient(145deg,#f4d3c6,#8e5546 40%,#e8b7a4 58%,#6b3a2f 84%,#c48b78)",
};

function varsDoMaterial(n: Nivel): CSSProperties {
  const m = n.material;
  return {
    "--cq-m0": m.m0,
    "--cq-m1": m.m1,
    "--cq-m2": m.m2,
    "--cq-tinta": m.tinta,
    "--cq-veludo": m.veludo,
    "--cq-moldura": MOLDURAS[m.moldura],
    "--cq-luz": m.luz,
    "--cq-gravura": m.escuro ? "0 -.06em 0 rgba(0,0,0,.7), 0 .04em 0 rgba(255,255,255,.12)" : "0 .06em 0 rgba(255,255,255,.45), 0 -.04em 0 rgba(0,0,0,.25)",
  } as CSSProperties;
}

const reais = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function Selo() {
  return (
    <svg className="cq-selo" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <circle cx="24" cy="24" r="22" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="24" cy="24" r="18.5" stroke="currentColor" strokeWidth=".8" opacity=".6" />
      <path d="M15 34 L24 13 L33 34" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M18.6 26.5 H29.4" stroke="currentColor" strokeWidth="2" />
      <path d="M24 6.5 l1.1 2.6 2.6 1.1 -2.6 1.1 -1.1 2.6 -1.1 -2.6 -2.6 -1.1 2.6 -1.1z" fill="currentColor" />
    </svg>
  );
}

function Cadeado() {
  return (
    <span className="cq-cadeado" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
    </span>
  );
}

/** A peça inteira. `completa` = a da vitrine, com selo, "concedida a", data e etiqueta. */
function Placa({ nivel, marca, data, completa }: { nivel: Nivel; marca: string; data: string | null; completa?: boolean }) {
  const t = useT();
  return (
    <span className="cq-quadro">
      <span className="cq-passe">
        <span className="cq-placa" data-bloqueada={data === null}>
          <span className="cq-parafuso cq-p1" />
          <span className="cq-parafuso cq-p2" />
          <span className="cq-parafuso cq-p3" />
          <span className="cq-parafuso cq-p4" />
          {completa && <Selo />}
          <span className="cq-marca">ACASSIA</span>
          <span className="cq-fio" />
          {completa && <span className="cq-rot">{t(nivel.nome).toUpperCase()}</span>}
          <span className="cq-valor">{nivel.gravado}</span>
          <span className="cq-rot">{t(nivel.legenda)}</span>
          <span className="cq-fio" />
          {completa && (
            <span className="cq-rot" style={{ fontSize: ".6em" }}>
              {t("CONCEDIDA A")}
            </span>
          )}
          <span className="cq-para">{marca}</span>
          {completa && (
            <span className="cq-miudo">
              <span>{data ? data.replaceAll("/", " · ") : "— · — · —"}</span>
              <span>{nivel.chave === "lenda" ? "Nº 001" : "ACASSIA.TECH"}</span>
            </span>
          )}
        </span>
        <span className="cq-vidro" />
        {data === null && <Cadeado />}
      </span>
      {completa && <span className="cq-etiqueta">{`${t(nivel.nome)} · ${t(nivel.marco)}`.toUpperCase()}</span>}
    </span>
  );
}

const ROTULO_DO_PREMIO: Record<TipoDoPremio, string> = { fisico: "Física", digital: "Digital", experiencia: "Experiência" };

function IconeDoPremio({ tipo }: { tipo: TipoDoPremio }) {
  const comum = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (tipo === "fisico")
    return (
      <svg {...comum}>
        <rect x="3" y="3" width="18" height="18" rx="1.5" />
        <rect x="7" y="7" width="10" height="10" rx=".5" />
      </svg>
    );
  if (tipo === "experiencia")
    return (
      <svg {...comum}>
        <path d="M2 16l20-6-3 9H6z" />
        <path d="M7 13l2-7 3 5" />
      </svg>
    );
  return (
    <svg {...comum}>
      <circle cx="12" cy="9" r="6" />
      <path d="M8.5 14L7 22l5-3 5 3-1.5-8" />
    </svg>
  );
}

interface Props {
  orgId: string;
  marca: string;
  totalCentavos: number;
  proxima: string | null;
  posicao: number;
  /** A data (já no fuso da organização) em que cada placa foi conquistada; `null` = ainda não. */
  datas: Record<string, string | null>;
}

export function ConquistasClient({ orgId, marca, totalCentavos, proxima, posicao, datas }: Props) {
  const t = useT();
  const conquistadas = NIVEIS.filter((n) => datas[n.chave]);
  const ultima = conquistadas.at(-1) ?? null;
  const proximoNivel = NIVEIS.find((n) => n.chave === proxima) ?? null;
  const [sel, setSel] = useState<string>(proximoNivel?.chave ?? ultima?.chave ?? NIVEIS[0].chave);
  const [festa, setFesta] = useState(false);

  // A festa toca sozinha uma vez por degrau novo.
  useEffect(() => {
    if (!ultima) return;
    const chave = `acassia:conquistas-vistas:${orgId}`;
    try {
      const vistas = Number(window.localStorage.getItem(chave) ?? "0");
      if (conquistadas.length > vistas) {
        // O "já vi" só existe no navegador: ler no render daria tela diferente entre servidor e cliente.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSel(ultima.chave);
        setFesta(true);
      }
      window.localStorage.setItem(chave, String(conquistadas.length));
    } catch {
      // Sem armazenamento (janela privada): só não toca a festa sozinha.
    }
  }, [orgId, ultima, conquistadas.length]);

  const nivel = NIVEIS.find((n) => n.chave === sel) ?? NIVEIS[0];
  const data = datas[nivel.chave] ?? null;
  const conquistada = data !== null;
  const tocando = festa && conquistada;
  const pct = Math.min(99, Math.floor((totalCentavos / nivel.centavos) * 100));
  const pctProxima = proximoNivel ? Math.min(99, Math.floor((totalCentavos / proximoNivel.centavos) * 100)) : 100;
  const confetes = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        left: `${(i * 53) % 100}%`,
        background: [nivel.material.m0, nivel.material.m1, nivel.material.m2, "#f3d983", "#c9c5ff", "#ffffff"][i % 6],
        animationDelay: `${((i * 0.37) % 3).toFixed(2)}s`,
        transform: `rotate(${i * 29}deg)`,
      })),
    [nivel],
  );
  const imagem = (formato: "stories" | "certificado") => `/api/v1/conquistas/${nivel.chave}/imagem?formato=${formato}`;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-text-muted">{t("Conquistas · A Voz")}</p>
          <h1 className="text-3xl font-bold text-text">{t("Placas AcassIA")}</h1>
          <p className="max-w-prose text-sm text-text-muted">
            {t("Cada degrau é a voz da sua marca ficando mais alta: da primeira palavra à lenda, contado pelo faturamento acumulado das vendas confirmadas.")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <div className="rounded-xl border border-border bg-surface px-3.5 py-2.5">
            <p className="text-xs text-text-muted">{t("Faturamento acumulado")}</p>
            <p className="font-mono text-lg font-semibold tabular-nums text-text">{reais(totalCentavos)}</p>
          </div>
          {proximoNivel && (
            <div className="rounded-xl border border-border bg-surface px-3.5 py-2.5">
              <p className="text-xs text-text-muted">{t("Próximo degrau")}</p>
              <p className="text-base font-bold text-text">
                {t(proximoNivel.nome)} <span className="font-mono text-sm text-accent">{pctProxima}%</span>
              </p>
            </div>
          )}
          <div className="rounded-xl border border-border bg-surface px-3.5 py-2.5">
            <p className="text-xs text-text-muted">{t("Conquistas")}</p>
            <p className="font-mono text-lg font-semibold tabular-nums text-text">
              {conquistadas.length} <span className="text-sm text-text-muted">/ {NIVEIS.length}</span>
            </p>
          </div>
        </div>
      </header>

      <section aria-label={t("Placa em destaque")} className="cq-vitrine" style={varsDoMaterial(nivel)}>
        <div className="cq-cone" aria-hidden="true" />
        {tocando && (
          <>
            <div className="cq-raios" aria-hidden="true" />
            {confetes.map((c, i) => (
              <span key={i} className="cq-confete" aria-hidden="true" style={c} />
            ))}
          </>
        )}
        <div className="relative flex flex-wrap items-center gap-10 px-5 pb-14 pt-12 md:px-14">
          <div className="flex min-w-0 flex-[1_1_360px] justify-center pb-8">
            <div key={`${nivel.chave}-${tocando}`} className={tocando ? "cq-entra" : "cq-flutua"} style={{ fontSize: "clamp(8.6px, 1.05vw, 11.5px)", maxWidth: "100%" }}>
              <Placa nivel={nivel} marca={marca} data={data} completa />
            </div>
          </div>

          <div className="flex min-w-0 flex-[1_1_400px] flex-col gap-5">
            {tocando ? (
              <div className="cq-sobe flex flex-col gap-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[#f3d983]">{t("Degrau destravado")}</p>
                <h2 className="text-4xl font-bold leading-tight">{t("Sua voz chegou a {marco}.").replace("{marco}", t(nivel.marco))}</h2>
                <p className="max-w-prose text-base leading-relaxed text-[#b4b0a5]">{t(nivel.descricao)}</p>
                <div className="flex flex-wrap gap-2.5">
                  <a href="#mostrar" className="inline-flex min-h-11 items-center rounded-xl bg-[#f3f1ea] px-4 text-sm font-bold text-[#16151a] hover:bg-white">
                    {t("Stories e certificado")}
                  </a>
                  <button type="button" onClick={() => setFesta(false)} className="inline-flex min-h-11 items-center rounded-xl border border-white/20 px-4 text-sm font-bold hover:bg-white/5">
                    {t("Voltar à vitrine")}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-2.5">
                  <span
                    className={`self-start rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-wider ${
                      conquistada ? "bg-[rgba(90,138,95,.22)] text-[#bfe0c2]" : nivel.chave === proxima ? "bg-[rgba(124,116,255,.22)] text-[#d9d6ff]" : "bg-white/10 text-[#cfcabd]"
                    }`}
                  >
                    {conquistada ? t("Conquistada em {data}").replace("{data}", data) : nivel.chave === proxima ? t("Próximo degrau") : t("Ainda bloqueada")}
                  </span>
                  <h2 className="text-3xl font-bold leading-tight md:text-4xl">{t(nivel.nome)}</h2>
                  <p className="max-w-prose text-base leading-relaxed text-[#b4b0a5]">{t(nivel.descricao)}</p>
                </div>

                {!conquistada && (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm text-[#b4b0a5]">{t("Faltam")}</span>
                      <span className="font-mono text-2xl font-semibold tabular-nums">{reais(Math.max(0, nivel.centavos - totalCentavos))}</span>
                    </div>
                    <div
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                      aria-label={t("Progresso até {marco}").replace("{marco}", t(nivel.marco))}
                      className="h-1.5 overflow-hidden rounded-full bg-white/10"
                    >
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: "linear-gradient(90deg, var(--cq-m2), var(--cq-m1))" }} />
                    </div>
                    <span className="text-xs text-[#8e8a7f]">{t("{pct}% do caminho até {marco}").replace("{pct}", String(pct)).replace("{marco}", t(nivel.marco))}</span>
                  </div>
                )}

                <ul className="flex flex-col border-t border-white/10">
                  {nivel.premios.map((p) => (
                    <li key={p.titulo} className="flex items-start gap-3.5 border-b border-white/10 py-3.5">
                      <span className="flex size-9 flex-none items-center justify-center rounded-lg border border-white/10 bg-white/5 text-[#e9e4d4]">
                        <IconeDoPremio tipo={p.tipo} />
                      </span>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-[15px] font-bold">
                          {t(p.titulo)}{" "}
                          <span
                            className="ml-1 rounded-full px-2 py-0.5 align-[2px] text-[11px] font-bold uppercase tracking-wide"
                            style={p.tipo === "fisico" ? { color: "#16151a", background: nivel.material.m1 } : p.tipo === "experiencia" ? { color: "#16151a", background: "#f3d983" } : { color: "#c9c5ff", background: "rgba(124,116,255,.16)" }}
                          >
                            {t(ROTULO_DO_PREMIO[p.tipo])}
                          </span>
                        </span>
                        <span className="text-sm leading-normal text-[#a8a499]">{t(p.texto)}</span>
                      </span>
                    </li>
                  ))}
                </ul>

                {conquistada && (
                  <div className="flex flex-wrap gap-2.5">
                    <button type="button" onClick={() => setFesta(true)} className="inline-flex min-h-11 items-center rounded-xl bg-[#f3f1ea] px-4 text-sm font-bold text-[#16151a] hover:bg-white">
                      {t("Rever o momento da conquista")}
                    </button>
                    <a href="#mostrar" className="inline-flex min-h-11 items-center rounded-xl border border-white/20 px-4 text-sm font-bold hover:bg-white/5">
                      {t("Stories e certificado")}
                    </a>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </section>

      <section aria-label={t("Sua parede")} className="space-y-3.5 rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold text-text">{t("Sua parede")}</h2>
          <p className="text-sm text-text-muted">{t("As placas crescem a cada degrau. Toque numa para vê-la na vitrine.")}</p>
        </div>
        <div className="overflow-x-auto pb-1.5">
          <div className="flex min-w-[1240px] flex-col gap-4">
            <div className="mx-[4%] h-0.5 bg-border" />
            <div className="-mt-5 grid grid-cols-9 items-end gap-1">
              {NIVEIS.map((n) => {
                const d = datas[n.chave] ?? null;
                return (
                  <button
                    key={n.chave}
                    type="button"
                    className="cq-mini"
                    aria-pressed={sel === n.chave}
                    onClick={() => {
                      setSel(n.chave);
                      setFesta(false);
                    }}
                    aria-label={`${t(n.nome)}, ${t(n.marco)}, ${d ? t("Conquistada em {data}").replace("{data}", d) : n.chave === proxima ? t("Próximo degrau") : t("Ainda bloqueada")}`}
                  >
                    <span className="cq-prego" aria-hidden="true" />
                    <span style={{ ...varsDoMaterial(n), fontSize: `${n.escala}px`, display: "block" }} aria-hidden="true">
                      <Placa nivel={n} marca={marca} data={d} />
                    </span>
                    <span className="flex flex-col items-center gap-0.5">
                      <span className="text-sm font-bold text-text">{t(n.nome)}</span>
                      <span className="font-mono text-xs text-text-muted">{t(n.marco)}</span>
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        d ? "bg-success-bg text-success-fg" : n.chave === proxima ? "bg-accent-soft text-accent" : "bg-surface-elevated text-text-muted"
                      }`}
                    >
                      {d ?? (n.chave === proxima ? t("Próximo") : t("Bloqueada"))}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mx-[4%] h-1.5 overflow-hidden rounded-full bg-surface-elevated" aria-hidden="true">
              <div className="h-full rounded-full bg-accent" style={{ width: `${(posicao * 100).toFixed(1)}%` }} />
            </div>
          </div>
        </div>
      </section>

      <section id="mostrar" aria-label={t("Para mostrar ao mundo")} className="space-y-4 rounded-2xl border border-border bg-surface p-6">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-text">{t("Para mostrar ao mundo")}</h2>
          <p className="text-sm text-text-muted">{t("A arte para Stories e o certificado da placa {nome}, com o nome da sua marca.").replace("{nome}", t(nivel.nome))}</p>
        </div>
        {conquistada ? (
          <div className="flex flex-wrap items-center gap-6">
            {/* eslint-disable-next-line @next/next/no-img-element -- imagem gerada na hora pela rota, sem otimização a fazer */}
            <img src={imagem("stories")} alt={t("Arte para Stories da placa {nome}").replace("{nome}", t(nivel.nome))} width={180} height={320} loading="lazy" className="h-80 w-[180px] rounded-2xl shadow-lg" />
            {/* eslint-disable-next-line @next/next/no-img-element -- idem */}
            <img src={imagem("certificado")} alt={t("Certificado da placa {nome}").replace("{nome}", t(nivel.nome))} width={420} height={297} loading="lazy" className="h-auto w-full max-w-[420px] rounded-md shadow-lg" />
            <div className="flex flex-col gap-2.5">
              <a href={imagem("stories")} download={`acassia-${nivel.chave}-stories.png`} className="inline-flex min-h-11 items-center rounded-xl bg-accent px-4 text-sm font-bold text-white hover:bg-accent-hover">
                {t("Baixar arte para Stories")}
              </a>
              <a href={imagem("certificado")} download={`acassia-${nivel.chave}-certificado.png`} className="inline-flex min-h-11 items-center rounded-xl border border-border px-4 text-sm font-bold text-text hover:bg-surface-elevated">
                {t("Baixar certificado")}
              </a>
            </div>
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-border p-4 text-sm text-text-muted">
            {t("Libera no dia em que você chegar a {marco}.").replace("{marco}", t(nivel.marco))}
          </p>
        )}
      </section>

      <section aria-label={t("Como contamos")} className="grid gap-4 rounded-2xl border border-border bg-surface p-5 md:grid-cols-3">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-text-muted">{t("O que conta")}</p>
          <p className="text-sm text-text">{t("Toda venda confirmada no AcassIA, em Pix, cartão e boleto, de qualquer número e produto da sua conta: a mesma soma do Dashboard.")}</p>
        </div>
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-text-muted">{t("O que sai")}</p>
          <p className="text-sm text-text">{t("Estornos e chargebacks saem da conta.")}</p>
        </div>
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-text-muted">{t("Quando destrava")}</p>
          <p className="text-sm text-text">{t("Na venda que cruza o marco. Na próxima vez que você abrir esta tela, a conquista aparece aqui.")}</p>
        </div>
      </section>
    </div>
  );
}
