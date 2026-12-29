/**
 * O desenho da Respiração da Estrela (canvas 2D): a estrela que se risca, o anel do ar e a mão com os 22 lugares.
 * Leve de propósito para celular simples: os brilhos são imagens prontas (nada de `shadowBlur`) e quem chama desenha a
 * ~30 quadros por segundo. Com pouco movimento pedido no aparelho (`quieto`), nada cresce nem gira: só a luz muda.
 */
import { LUGARES_DA_MAO, PONTAS, tracoDe } from "@/lib/area-do-cliente/estrela";

/** Os lugares, na ordem em que acendem: 3 no eixo da palma, 7 montes, 12 falanges. */
const LUGARES: ReadonlyArray<readonly [number, number]> = [
  [98, 140], [98, 160], [98, 180],
  [76, 120], [95, 117], [114, 118], [130, 124], [74, 150], [124, 146], [122, 166],
  [76, 98], [95, 96], [114, 96], [133, 102], [76, 78], [95, 72], [114, 75], [133, 86], [76, 59], [95, 46], [114, 53], [133, 71],
];
const CONTORNO =
  "M66 122V50q0-11 9.500-11t9.500 11v52M85 102V30q0-11 10-11t10 11v70M105 100V37q0-11 9.500-11t9.500 11v68M124 105V60q0-10 9-10t9 10v78q0 34-18 50v26M66 122l-19-26q-8-10-16-4t0 16l32 56q8 14 14 20v30";
const LINHAS_DA_PALMA = "M76 128q26 14 54-4M74 142q30 6 48 26M92 124q-14 22-8 56";
const CENTRO_DA_MAO = [94, 140] as const;

export interface EstadoDaCena {
  tela: "capa" | "pratica" | "fim";
  /** Segundos desde que a tela abriu. */
  relogio: number;
  /** O ar: 0 vazio, 1 cheio. */
  sopro: number;
  /** O toque dela, 0 a 1. */
  toque: number;
  /** Linhas da estrela já riscadas (0 a 8, com fração). */
  linhas: number;
  /** A estrela indo para a mão, 0 a 1. */
  pouso: number;
  /** A noite que cai no fim, 0 a 1. */
  noite: number;
  acesas: number;
  /** Em que lugar (1 a 22) a estrela de hoje pousa. */
  lugar: number;
}

const mistura = (a: number, b: number, k: number) => a + (b - a) * k;
const entre01 = (v: number) => Math.max(0, Math.min(1, v));
const suave = (v: number) => v * v * (3 - 2 * v);
/** Um "acaso" fixo por índice: a poeira e o traço à mão não pulam de um quadro para o outro. */
const acaso = (i: number) => {
  const v = Math.sin(i * 127.1) * 43758.5;
  return v - Math.floor(v);
};

function luzPronta(lado: number, cores: Array<[number, string]>): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = lado;
  const g = c.getContext("2d");
  if (g) {
    const r = g.createRadialGradient(lado / 2, lado / 2, 0, lado / 2, lado / 2, lado / 2);
    for (const [onde, cor] of cores) r.addColorStop(onde, cor);
    g.fillStyle = r;
    g.fillRect(0, 0, lado, lado);
  }
  return c;
}

export function montarCena(x: CanvasRenderingContext2D, quieto: boolean) {
  const faisca = luzPronta(128, [[0, "#fff3cfff"], [0.18, "#ffd27acc"], [0.5, "#e08a3633"], [1, "#e08a3600"]]);
  const halo = luzPronta(256, [[0, "#e0893acc"], [0.35, "#b8622677"], [1, "#7a3a1400"]]);
  const contorno = new Path2D(CONTORNO);
  const palma = new Path2D(LINHAS_DA_PALMA);

  const luz = (img: HTMLCanvasElement, a: number, b: number, raio: number, forca: number) => {
    x.globalAlpha = entre01(forca);
    x.drawImage(img, a - raio, b - raio, 2 * raio, 2 * raio);
    x.globalAlpha = 1;
  };
  const ponta = (k: number, raio: number, giro: number): [number, number] => {
    const a = -Math.PI / 2 + (k * 2 * Math.PI) / PONTAS + giro;
    return [Math.cos(a) * raio, Math.sin(a) * raio];
  };
  /** A linha `i` até a fração `ate`, com a leve curva de quem risca à mão. */
  const linha = (i: number, ate: number, raio: number, giro: number): Array<[number, number]> => {
    const [de, para] = tracoDe(i);
    const A = ponta(de, raio, giro);
    const B = ponta(para, raio, giro);
    const curva = (acaso(i + 3) - 0.5) * 0.035;
    const passos = Math.max(1, Math.ceil(26 * ate));
    return Array.from({ length: passos + 1 }, (_, j) => {
      const t = (ate * j) / passos;
      const w = Math.sin(t * Math.PI) * curva + Math.sin(t * 9 + i) * 0.0022;
      return [mistura(A[0], B[0], t) - (B[1] - A[1]) * w, mistura(A[1], B[1], t) + (B[0] - A[0]) * w];
    });
  };
  const risca = (pontos: ReadonlyArray<readonly [number, number]>, largura: number, cor: string) => {
    x.beginPath();
    pontos.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
    x.lineWidth = largura;
    x.strokeStyle = cor;
    x.stroke();
  };

  const mao = (k: number, escala: number, acesas: number, relogio: number) => {
    x.save();
    x.scale(escala, escala);
    x.translate(-CENTRO_DA_MAO[0], -CENTRO_DA_MAO[1]);
    x.lineCap = x.lineJoin = "round";
    x.globalAlpha = k * 0.95;
    x.lineWidth = 2;
    x.strokeStyle = "#e9c98d";
    x.stroke(contorno);
    x.globalAlpha = k * 0.28;
    x.lineWidth = 1;
    x.stroke(palma);
    if (acesas > 1) {
      x.globalAlpha = k * 0.38;
      risca(LUGARES.slice(0, acesas), 0.7, "#ffd98c");
    }
    LUGARES.forEach(([a, b], i) => {
      if (i >= acesas) {
        x.globalAlpha = k * 0.3;
        x.beginPath();
        x.arc(a, b, 1.3, 0, 7);
        x.fillStyle = "#e9c98d";
        x.fill();
        return;
      }
      luz(faisca, a, b, 11, 0.95 * k * (quieto ? 1 : 0.82 + 0.18 * Math.sin(relogio * 1.1 + i * 1.7)));
      x.globalAlpha = k;
      x.beginPath();
      for (let j = 0; j < 16; j++) {
        const ang = (j * Math.PI) / 8 - Math.PI / 2;
        const r = j % 2 ? 1.5 : 4.2;
        x.lineTo(a + Math.cos(ang) * r, b + Math.sin(ang) * r);
      }
      x.fillStyle = "#fff0cc";
      x.fill();
    });
    x.restore();
    x.globalAlpha = 1;
  };

  return function desenhar(largura: number, altura: number, densidade: number, e: EstadoDaCena) {
    x.setTransform(densidade, 0, 0, densidade, 0, 0);
    x.globalCompositeOperation = "source-over";
    x.fillStyle = "#120c09";
    x.fillRect(0, 0, largura, altura);
    const cx = largura / 2;
    const cy = altura * (e.tela === "capa" ? 0.29 : 0.41);
    const base = Math.min(largura * 0.4, altura * 0.23);
    const ar = suave(e.sopro);
    const raio = base * (quieto ? 0.93 : mistura(0.8, 1.03, ar));
    const escala = (base * 2.35) / 220;

    x.globalCompositeOperation = "lighter";
    luz(halo, cx, cy, base * (quieto ? 2.4 : mistura(1.9, 2.9, ar)), mistura(0.22, 0.55, ar) * (1 - e.pouso * 0.6) + e.toque * 0.2);
    x.save();
    x.translate(cx, cy);
    if (!quieto) {
      for (let i = 0; i < 34; i++) {
        const v = (e.relogio * 0.012 * (0.5 + acaso(i)) + acaso(i + 50)) % 1;
        const a = acaso(i + 90) * 6.28 + e.relogio * 0.02;
        const r = base * mistura(1.65, 0.25, v * (0.55 + 0.45 * ar));
        luz(faisca, Math.cos(a) * r, Math.sin(a) * r, 1.6 + 2 * acaso(i + 7), 0.5 * Math.sin(v * Math.PI) * (1 - e.pouso));
      }
    }

    const soMao = e.tela === "fim" || (e.tela === "capa" && e.acesas > 0);
    if (soMao || e.pouso) mao(soMao ? 1 : suave(Math.min(1, e.pouso * 1.6)), escala, e.acesas, e.relogio);
    if (!soMao) {
      const ida = suave(entre01(e.pouso * 1.4 - 0.4));
      const encolhe = mistura(1, 0.1, ida);
      const r = raio * encolhe;
      const giro = quieto ? 0 : Math.sin(e.relogio * 0.05) * 0.05;
      const alvo = LUGARES[Math.min(LUGARES_DA_MAO, Math.max(1, e.lugar)) - 1] ?? CENTRO_DA_MAO;
      x.translate((alvo[0] - CENTRO_DA_MAO[0]) * escala * ida, (alvo[1] - CENTRO_DA_MAO[1]) * escala * ida);
      x.lineCap = "round";
      // O anel é o ar: oito ondas que abrem ao puxar e assentam ao soltar.
      if (e.pouso < 1) {
        const anel = Array.from({ length: 181 }, (_, i): [number, number] => {
          const a = (i / 180) * 2 * Math.PI;
          const q = raio * (1.13 + 0.05 * ar * Math.cos(8 * a + (quieto ? 0 : e.relogio * 0.12)));
          return [Math.cos(a) * q, Math.sin(a) * q];
        });
        x.globalAlpha = (0.2 + 0.5 * ar) * (1 - e.pouso);
        risca(anel, 1.4, "#f0c070");
        x.globalAlpha = 1;
      }
      for (let i = 0; i < PONTAS; i++) risca(linha(i, 1, r, giro), 1.2, `rgba(214,170,105,${0.2 * (1 - e.pouso)})`);
      const pontasAcesas = new Set<number>();
      for (let i = 0; i < Math.ceil(e.linhas); i++) {
        const feito = Math.min(1, e.linhas - i);
        const risco = linha(i, feito, r, giro);
        risca(risco, 9 * encolhe, "rgba(224,138,54,.10)");
        risca(risco, 4.5 * encolhe, "rgba(255,190,100,.22)");
        risca(risco, Math.max(0.9, 1.9 * encolhe), "#ffe6b0");
        const [de, para] = tracoDe(i);
        pontasAcesas.add(de);
        const fim = risco[risco.length - 1];
        if (feito >= 1) pontasAcesas.add(para);
        else if (fim) luz(faisca, fim[0], fim[1], 26 + e.toque * 12, 0.95);
      }
      for (const k of pontasAcesas) luz(faisca, ...ponta(k, r, giro), 15 * Math.max(0.16, encolhe), 0.8);
      if (e.pouso > 0.5) luz(faisca, 0, 0, base * 0.3, 1.5 * (e.pouso - 0.5));
    }
    x.restore();
    x.globalCompositeOperation = "source-over";
    if (e.noite > 0) {
      x.fillStyle = `rgba(8,5,3,${0.72 * entre01(e.noite)})`;
      x.fillRect(0, 0, largura, altura);
    }
  };
}
