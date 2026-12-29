"use client";

/**
 * A tela da Respiração da Estrela: junta a prática (`estrela.ts`), a cena (`_cena.ts`), o som (`_som.ts`) e a fala
 * (`_falas.ts`) num relógio só. Ela pode só acompanhar ou segurar a tela enquanto puxa o ar, e aí o ritmo é o dela.
 *
 * Em português: a voz é gravada (o convite na área só aparece em pt-BR). Sem oferta nenhuma aqui dentro.
 */
import * as React from "react";

import { andar, linhasDesenhadas, novaPratica, pousoDeHoje, PALAVRAS, RESPIRACOES, LUGARES_DA_MAO, type MaoDaCliente, type Palavra, type Pratica } from "@/lib/area-do-cliente/estrela";

import { SERIF } from "../_tema";
import { montarCena } from "./_cena";
import { FALAS, type Fala } from "./_falas";
import { abrirAudio, montarSom, type Som } from "./_som";

const NOME: Record<Palavra, string> = { paz: "Paz", coragem: "Coragem", clareza: "Clareza", descanso: "Descanso" };
const FALA_DA_PALAVRA: Record<Palavra, Fala> = { paz: "lpaz", coragem: "lcoragem", clareza: "lclareza", descanso: "ldescanso" };
const CONTORNO = "min-h-[54px] w-full max-w-[340px] rounded-full border border-[#a78a5c] px-6 text-[19px] text-[#fbeed3] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#ffd98c]";
const CAMADA = "absolute inset-0 flex flex-col items-center px-6 pb-[max(26px,env(safe-area-inset-bottom))] pt-[max(22px,env(safe-area-inset-top))] text-center select-none";
/** A chegada, antes da primeira respiração, e o fecho, depois da última. */
const CHEGADA_S = 12;
const FECHO_S = 28;

type Momento = "parada" | "chega" | "respira" | "fecha";
interface Maquina {
  momento: Momento;
  pratica: Pratica;
  relogio: number;
  /** Segundos dentro do momento atual. */
  cena: number;
  sopro: number;
  toque: number;
  linhasSoadas: number;
  fila: Array<{ quando: number; faz: () => void }>;
  parado: boolean;
}
const maquinaNova = (): Maquina => ({ momento: "parada", pratica: novaPratica(), relogio: 0, cena: 0, sopro: 0, toque: 0, linhasSoadas: 0, fila: [], parado: false });

const vibra = (ms: number | number[]) => {
  if ("vibrate" in navigator) navigator.vibrate(ms);
};

export function RespiracaoDaEstrela({ slug, area, mao: maoInicial }: { slug: string; area: string; mao: MaoDaCliente }) {
  const [tela, setTela] = React.useState<"capa" | "pratica" | "fim">("capa");
  const [mao, setMao] = React.useState(maoInicial);
  const [gesto, setGesto] = React.useState("");
  const [legenda, setLegenda] = React.useState("");
  const [conta, setConta] = React.useState("");
  const [fone, setFone] = React.useState(false);
  const [segurando, setSegurando] = React.useState(false);
  const [parado, setParado] = React.useState(false);
  const [abrindo, setAbrindo] = React.useState(false);
  const [guardado, setGuardado] = React.useState<"indo" | "sim" | "falhou">("indo");
  const [levada, setLevada] = React.useState<Palavra | null>(null);

  const tecido = React.useRef<HTMLCanvasElement>(null);
  const m = React.useRef<Maquina>(maquinaNova());
  const audio = React.useRef<{ ctx: AudioContext; som: Som } | null>(null);
  const trava = React.useRef<WakeLockSentinel | null>(null);
  const vozes = React.useRef<Promise<Array<[Fala, ArrayBuffer]>> | null>(null);
  // O laço de desenho vive fora do React: lê daqui o que a tela mostra agora.
  const agora = React.useRef({ tela, mao });
  React.useEffect(() => {
    agora.current = { tela, mao };
  }, [tela, mao]);

  const guardar = React.useCallback(
    async (palavra: Palavra | null) => {
      setGuardado("indo");
      setLevada(palavra);
      try {
        const r = await fetch(`/api/v1/area/publica/${slug}/pratica`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(palavra ? { palavra } : {}),
        });
        if (!r.ok) throw new Error(String(r.status));
        setMao(((await r.json()) as { data: MaoDaCliente }).data);
        setGuardado("sim");
      } catch {
        setGuardado("falhou");
      }
    },
    [slug],
  );

  const acordada = async () => {
    // Sem a trava (iPhone antigo, bateria baixa) a prática segue; a tela só pode apagar mais cedo.
    trava.current = (await navigator.wakeLock?.request("screen").catch(() => null)) ?? null;
  };
  const desligarSom = React.useCallback((depoisMs = 0) => {
    const a = audio.current;
    audio.current = null;
    void trava.current?.release().catch(() => undefined);
    trava.current = null;
    if (!a) return;
    a.ctx.onstatechange = null;
    setTimeout(() => void a.ctx.close().catch(() => undefined), depoisMs);
  }, []);

  const pausar = React.useCallback((v: boolean) => {
    const q = m.current;
    const a = audio.current;
    if (q.momento === "parada" || q.parado === v || !a) return;
    q.parado = v;
    q.pratica.dedo = false;
    setSegurando(false);
    setParado(v);
    if (v) {
      void a.ctx.suspend();
      void trava.current?.release().catch(() => undefined);
    } else {
      void a.ctx.resume();
      void acordada();
    }
  }, []);

  const comecar = async () => {
    setAbrindo(true);
    const ctx = abrirAudio();
    const abertas = new Map<Fala, AudioBuffer>();
    await Promise.allSettled(((await vozes.current) ?? []).map(async ([id, b]) => abertas.set(id, await ctx.decodeAudioData(b.slice(0)))));
    const manha = new Date().getHours() >= 5 && new Date().getHours() < 12;
    const som = montarSom(ctx, { fone, vozes: abertas, tom: manha ? 1.1225 : 1 });
    audio.current = { ctx, som };
    const q = (m.current = { ...maquinaNova(), momento: "chega" });
    const t = ctx.currentTime + 0.03;
    som.entra(t);
    som.sino(t + 0.4);
    const volta = mao.n > 0;
    q.fila.push({ quando: 2, faz: () => diz(volta ? "v1" : "i1") }, { quando: 8.4, faz: () => diz("i2") });
    const ultima = mao.palavra;
    if (volta && ultima) q.fila.push({ quando: 4.4, faz: () => diz(FALA_DA_PALAVRA[ultima]) });
    ctx.onstatechange = () => {
      if (ctx.state !== "running" && !m.current.parado) pausar(true); // ligação ou outro app tomou o som
    };
    setGesto("");
    setLegenda("");
    setConta("");
    setParado(false);
    setLevada(null);
    setTela("pratica");
    setAbrindo(false);
    void acordada();
  };

  /** Fala e legenda juntas; a legenda some um pouco depois da voz. */
  const diz = React.useCallback((id: Fala) => {
    const a = audio.current;
    if (!a) return;
    const texto = FALAS[id];
    setLegenda(texto);
    const dura = a.som.fala(id, a.ctx.currentTime + 0.05) || 3;
    m.current.fila.push({ quando: m.current.relogio + dura + 2.2, faz: () => setLegenda((l) => (l === texto ? "" : l)) });
  }, []);

  const passo = React.useCallback(
    (dt: number) => {
      const q = m.current;
      q.relogio += dt;
      q.cena += dt;
      const vencidas = q.fila.filter((f) => f.quando <= q.relogio);
      q.fila = q.fila.filter((f) => f.quando > q.relogio);
      for (const f of vencidas) f.faz();
      const a = audio.current;
      const s = q.pratica;
      q.toque += ((s.dedo ? 1 : 0) - q.toque) * Math.min(1, dt * 14);
      if (q.momento === "parada" || !a) {
        q.sopro = 0.5 - 0.5 * Math.cos(q.relogio * 0.628);
        return;
      }
      const t = a.ctx.currentTime + 0.03;
      const puxa = () => {
        a.som.puxa(t);
        setGesto("Puxe o ar");
        setConta(`${s.feitas + 1} de ${RESPIRACOES}`);
      };
      if (q.momento === "chega") {
        if (q.cena < CHEGADA_S) return;
        q.momento = "respira";
        puxa();
        diz("p1");
      } else if (q.momento === "respira") {
        const mudou = andar(s, dt);
        q.sopro = s.fase === "puxa" ? s.p : 1 - s.p;
        const inteiras = Math.floor(linhasDesenhadas(s) + 1e-6);
        if (inteiras > q.linhasSoadas) {
          q.linhasSoadas = inteiras;
          a.som.linha(inteiras - 1, t);
          vibra(18);
        }
        if (mudou === "solta") {
          a.som.solta(t);
          setGesto("Solte devagar");
          if (s.feitas === 0) diz("s1");
        } else if (mudou === "puxa") {
          puxa();
          const id = `d${s.feitas}`;
          if (id in FALAS) diz(id as Fala);
          if (s.feitas === RESPIRACOES / 2) a.som.sino(t);
        } else if (mudou === "fim") {
          q.momento = "fecha";
          q.cena = 0;
          setGesto("");
          setConta("");
          setSegurando(false);
          s.dedo = false;
          a.som.fecha(t);
          a.som.sino(t + 0.1);
          vibra([30, 80, 30]);
          const { mao: antes } = agora.current;
          const completou = !antes.feitaHoje && pousoDeHoje(antes).lugar === LUGARES_DA_MAO;
          const em = (seg: number, faz: () => void) => q.fila.push({ quando: q.relogio + seg, faz });
          em(2.5, () => diz(completou ? "f22" : "f1"));
          em(6.5, () => diz("f2"));
          em(12.5, () => diz("f3"));
          em(19, () => audio.current?.som.sai(audio.current.ctx.currentTime));
        }
      } else {
        q.sopro += (0.25 - q.sopro) * dt * 0.5;
        if (q.cena < FECHO_S) return;
        q.momento = "parada";
        q.fila = [];
        desligarSom(600);
        setTela("fim");
        void guardar(null);
      }
    },
    [desligarSom, diz, guardar],
  );

  // A tela e o relógio: ~30 quadros por segundo bastam e poupam a bateria do celular dela.
  React.useEffect(() => {
    const c = tecido.current;
    const x = c?.getContext("2d");
    if (!c || !x) return;
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const desenhar = montarCena(x, quieto);
    let quadro = 0;
    let ultimo = 0;
    let largura = 0;
    let altura = 0;
    let densidade = 1;
    const medir = () => {
      densidade = Math.min(2, window.devicePixelRatio || 1);
      largura = c.clientWidth;
      altura = c.clientHeight;
      c.width = largura * densidade;
      c.height = altura * densidade;
    };
    const gira = (t: number) => {
      quadro = requestAnimationFrame(gira);
      if (t - ultimo < 31) return;
      const dt = Math.min(0.1, (t - ultimo) / 1000);
      ultimo = t;
      const q = m.current;
      if (!q.parado) passo(dt);
      const { tela: qual, mao: dela } = agora.current;
      const pouso = pousoDeHoje(dela);
      const fecho = q.momento === "fecha";
      desenhar(largura, altura, densidade, {
        tela: qual,
        relogio: q.relogio,
        sopro: q.sopro,
        toque: q.toque,
        linhas: qual === "capa" ? (quieto ? 8 : Math.min(8, (q.relogio * 0.55) % 11)) : linhasDesenhadas(q.pratica),
        pouso: fecho ? Math.max(0, Math.min(1, (q.cena - 6.5) / 6)) : 0,
        noite: fecho ? (q.cena - 17) / 8 : 0,
        acesas: qual === "pratica" ? pouso.acesas : dela.n,
        lugar: pouso.lugar,
      });
    };
    medir();
    const olho = new ResizeObserver(medir);
    olho.observe(c);
    quadro = requestAnimationFrame(gira);
    return () => {
      cancelAnimationFrame(quadro);
      olho.disconnect();
    };
  }, [passo]);

  React.useEffect(() => {
    // Um áudio que não chega vira só legenda: a prática não para por causa dele.
    vozes.current = Promise.allSettled(
      (Object.keys(FALAS) as Fala[]).map(async (id): Promise<[Fala, ArrayBuffer]> => {
        const r = await fetch(`/area-voz/estrela/${id}.mp3`);
        if (!r.ok) throw new Error(String(r.status));
        return [id, await r.arrayBuffer()];
      }),
    ).then((todas) => todas.flatMap((v) => (v.status === "fulfilled" ? [v.value] : [])));
    const saiu = () => document.hidden && pausar(true);
    document.addEventListener("visibilitychange", saiu);
    return () => {
      document.removeEventListener("visibilitychange", saiu);
      desligarSom();
    };
  }, [desligarSom, pausar]);

  const segurar = (v: boolean) => {
    const q = m.current;
    if (q.momento !== "respira" || q.parado) return;
    if (v && !q.pratica.dedo) vibra(12);
    q.pratica.dedo = v;
    if (v) q.pratica.aoVivo = true;
    setSegurando(v);
  };
  const paraACapa = () => {
    desligarSom();
    m.current = maquinaNova();
    setParado(false);
    setTela("capa");
  };

  const n = mao.n;
  const completa = n === LUGARES_DA_MAO;
  return (
    <main className={`${SERIF} fixed inset-0 overflow-hidden overscroll-none bg-[#120c09] text-[19px] leading-[1.45] text-[#fbeed3] [-webkit-touch-callout:none]`} data-testid="travessia">
      <canvas ref={tecido} className="absolute inset-0 size-full" aria-hidden />

      {tela === "capa" ? (
        <div className={`${CAMADA} justify-end gap-3 overflow-y-auto`}>
          <a href={area} className="absolute left-5 top-[max(14px,env(safe-area-inset-top))] inline-flex min-h-12 items-center text-[17px] text-[#e6d3ae]">
            Voltar
          </a>
          <p className="text-[17px] text-[#cbb58d]">{n === 0 ? "Travessia, primeira noite" : "Travessia"}</p>
          <h1 className="text-[clamp(32px,9vw,44px)] leading-[1.1]">{completa ? "A sua mão está completa" : n ? "A sua mão guardou" : "A Respiração da Estrela"}</h1>
          <p className="max-w-[24em] text-[#e6d3ae]">
            {n ? `${n} de ${LUGARES_DA_MAO} estrelas.${mao.palavra ? ` Sua última palavra foi ${mao.palavra}.` : ""}` : "Você respira. A luz desenha. São 3 minutos."}
          </p>
          <button type="button" className={`${CONTORNO} ${fone ? "border-[#f0c878] bg-[#3b2816]" : ""}`} aria-pressed={fone} onClick={() => setFone(!fone)}>
            {fone ? "Som para fone ligado" : "Estou de fone"}
          </button>
          <button
            type="button"
            className="min-h-[62px] w-full max-w-[340px] rounded-full bg-[#f0c878] px-10 text-[21px] text-[#23160b] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#ffd98c] disabled:opacity-70"
            onClick={() => void comecar().catch(() => setAbrindo(false))}
            disabled={abrindo}
            data-testid="travessia-comecar"
          >
            {abrindo ? "Abrindo…" : "Começar"}
          </button>
          <p className="text-[16px] text-[#cbb58d]">Se ficar tonta, volte a respirar do seu jeito.</p>
        </div>
      ) : null}

      {tela === "pratica" ? (
        <div className={CAMADA}>
          <div className="flex w-full items-center justify-between text-[#e6d3ae]">
            <button type="button" className="min-h-[52px] min-w-16" onClick={() => pausar(!parado)}>
              {parado ? "Continuar" : "Pausar"}
            </button>
            <span className="text-[17px] text-[#cbb58d]">{conta}</span>
            <button type="button" className="min-h-[52px] min-w-16" onClick={paraACapa}>
              Parar
            </button>
          </div>
          <button
            type="button"
            aria-label="Segure enquanto puxa o ar, se quiser"
            className="w-full flex-1 touch-none rounded-[28px] focus-visible:outline-3 focus-visible:-outline-offset-6 focus-visible:outline-[#ffd98c]"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              segurar(true);
            }}
            onPointerUp={() => segurar(false)}
            onPointerCancel={() => segurar(false)}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              if (e.key !== " " && e.key !== "Enter") return;
              e.preventDefault();
              segurar(true);
            }}
            onKeyUp={() => segurar(false)}
            onBlur={() => segurar(false)}
          />
          <div className="pointer-events-none flex w-full flex-col items-center gap-3">
            <p className="min-h-[46px] text-[32px] leading-[1.4]" data-testid="travessia-gesto">{gesto}</p>
            <p className="flex min-h-14 max-w-[21em] items-center text-[#f3dfb6]" aria-live="polite">{legenda}</p>
            <p className={`min-h-[50px] text-[17px] ${segurando ? "text-[#ffe6b0]" : "text-[#e6d3ae]"}`}>{gesto ? "Se quiser, segure a tela enquanto puxa o ar." : ""}</p>
          </div>
        </div>
      ) : null}

      {tela === "fim" ? (
        <div className={`${CAMADA} justify-end gap-3`} data-testid="travessia-fim">
          <p aria-live="polite">
            {guardado === "falhou"
              ? "Não consegui guardar agora. Veja a sua internet e tente de novo."
              : levada
                ? guardado === "sim"
                  ? `${NOME[levada]}. Guardei. Da próxima vez, eu lembro.`
                  : "Guardando…"
                : completa
                  ? "As 22 estrelas estão na sua mão. Que palavra você leva?"
                  : "Que palavra você leva hoje?"}
          </p>
          {guardado === "falhou" ? (
            <button type="button" className={CONTORNO} onClick={() => void guardar(levada)}>
              Tentar de novo
            </button>
          ) : levada ? null : (
            <div className="grid w-full max-w-[340px] grid-cols-2 gap-2.5">
              {PALAVRAS.map((p) => (
                <button key={p} type="button" className={CONTORNO} disabled={guardado === "indo"} onClick={() => void guardar(p)}>
                  {NOME[p]}
                </button>
              ))}
            </div>
          )}
          <a href={area} className={`${CONTORNO} inline-flex items-center justify-center`}>
            Voltar para a minha área
          </a>
          <p className="min-h-6 text-[16px] text-[#cbb58d]">{guardado === "sim" ? "Pode fechar. A sua estrela já ficou guardada." : ""}</p>
        </div>
      ) : null}
    </main>
  );
}
