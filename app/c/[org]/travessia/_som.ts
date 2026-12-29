/**
 * O som da Respiração da Estrela, feito na hora (Web Audio): um acorde grave que abre quando ela puxa o ar e fecha
 * quando solta, um sopro que dá para seguir de olhos fechados, uma nota por linha e o sino. A música abaixa sob a voz.
 *
 * `fone`: dois tons quase iguais, um em cada ouvido (146,83 e 152,83 Hz), bem baixos. Na tela é só "som para fone": a
 * ciência sobre isso é dividida, e a área não promete efeito.
 */
import type { Fala } from "./_falas";

export interface Som {
  entra(t: number): void;
  puxa(t: number): void;
  solta(t: number): void;
  sino(t: number): void;
  linha(i: number, t: number): void;
  fecha(t: number): void;
  /** Devolve a duração da fala, ou 0 se o áudio dela não carregou (a legenda segue sozinha). */
  fala(id: Fala, t: number): number;
  sai(t: number): void;
}

const NOTAS = [293.66, 369.99, 440, 493.88, 440, 587.33, 493.88, 587.33];
type Parcial = [vezes: number, volume: number, cauda: number];

/** Chame dentro do toque dela: o celular só libera som assim. */
export function abrirAudio(): AudioContext {
  const sessao = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (sessao) sessao.type = "playback"; // iPhone: tocar mesmo com a chave lateral no silencioso
  const ctx = new AudioContext();
  void ctx.resume();
  return ctx;
}

export function montarSom(ctx: AudioContext, op: { fone: boolean; vozes: Map<Fala, AudioBuffer>; tom: number }): Som {
  // A melodia começa de um lugar diferente a cada noite.
  const giro = Math.floor(Math.random() * NOTAS.length);
  const ganho = (valor: number, destino: AudioNode) => {
    const g = ctx.createGain();
    g.gain.value = valor;
    g.connect(destino);
    return g;
  };
  const limite = ctx.createDynamicsCompressor();
  limite.threshold.value = -8;
  limite.ratio.value = 8;
  limite.attack.value = 0.01;
  limite.release.value = 0.3;
  limite.connect(ctx.destination);
  const geral = ganho(0, limite);
  const musica = ganho(1, geral);
  const voz = ganho(1.15, geral);

  // A sala: 4,5 s de cauda escura, só para a música. A voz fica seca e perto.
  const amostras = Math.floor(ctx.sampleRate * 4.5);
  const eco = ctx.createBuffer(2, amostras, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = eco.getChannelData(c);
    let y = 0;
    for (let i = 0; i < amostras; i++) {
      y += 0.22 * (Math.random() * 2 - 1 - y);
      d[i] = y * (1 - i / amostras) ** 3 * Math.min(1, i / 900);
    }
  }
  const sala = ctx.createConvolver();
  sala.buffer = eco;
  sala.connect(ganho(0.55, musica));

  const abertura = ctx.createBiquadFilter();
  abertura.type = "lowpass";
  abertura.frequency.value = 380;
  abertura.Q.value = 0.4;
  abertura.connect(musica);
  abertura.connect(ganho(0.5, sala));
  const acorde: Array<[hz: number, volume: number, lado: number]> = [
    [73.42, 0.16, 0],
    [110, 0.11, -0.35],
    [146.83, 0.085, 0.35],
    [220, 0.035, -0.6],
    [293.66, 0.022, 0.6],
  ];
  for (const [hz, volume, lado] of acorde) {
    const pan = ctx.createStereoPanner();
    pan.pan.value = lado;
    pan.connect(abertura);
    for (const desafino of [-2.5, 2.5]) {
      const o = ctx.createOscillator();
      o.type = hz < 100 ? "sine" : "triangle";
      o.frequency.value = hz * op.tom;
      o.detune.value = desafino;
      o.connect(ganho(volume / 2, pan));
      o.start();
    }
  }

  // O sopro: ruído macio de 6 s, com o começo costurado no fim para o laço não estalar.
  const n = ctx.sampleRate * 6;
  const costura = 2400;
  const ruido = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ruido.getChannelData(c);
    let b = 0;
    for (let i = 0; i < n; i++) d[i] = b = 0.985 * b + 0.05 * (Math.random() * 2 - 1);
    for (let i = 0; i < costura; i++) d[i] = (d[i] ?? 0) * (i / costura) + (d[n - costura + i] ?? 0) * (1 - i / costura);
  }
  const ar = ctx.createBufferSource();
  ar.buffer = ruido;
  ar.loop = true;
  ar.loopEnd = (n - costura) / ctx.sampleRate;
  const corDoAr = ctx.createBiquadFilter();
  corDoAr.type = "bandpass";
  corDoAr.frequency.value = 420;
  corDoAr.Q.value = 0.5;
  const sopro = ganho(0, musica);
  ar.connect(corDoAr);
  corDoAr.connect(sopro);
  ar.start();

  let dosOuvidos: GainNode | null = null;
  if (op.fone) {
    dosOuvidos = ganho(0, geral);
    const lados = ctx.createChannelMerger(2);
    lados.connect(dosOuvidos);
    [146.83, 152.83].forEach((hz, lado) => {
      const o = ctx.createOscillator();
      o.frequency.value = hz;
      o.connect(lados, 0, lado);
      o.start();
    });
  }

  const toca = (hz: number, volume: number, cauda: number, t: number, parciais: Parcial[]) => {
    for (const [vezes, v, c] of parciais) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = hz * vezes * op.tom;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(volume * v, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + cauda * c);
      o.connect(g);
      g.connect(musica);
      g.connect(sala);
      o.start(t);
      o.stop(t + cauda * c + 0.05);
    }
  };

  return {
    entra(t) {
      geral.gain.setTargetAtTime(0.9, t, 1.6);
      dosOuvidos?.gain.setTargetAtTime(0.035, t + 20, 4);
    },
    puxa(t) {
      abertura.frequency.setTargetAtTime(1700, t, 1.6);
      sopro.gain.setTargetAtTime(0.44, t, 1.1);
      corDoAr.frequency.setTargetAtTime(760, t, 1.6);
    },
    solta(t) {
      abertura.frequency.setTargetAtTime(380, t, 2);
      sopro.gain.setTargetAtTime(0.05, t + 0.4, 1.9);
      corDoAr.frequency.setTargetAtTime(300, t, 2);
    },
    sino: (t) => toca(146.83, 0.2, 8, t, [[1, 1, 1], [1.004, 0.6, 1], [2.76, 0.4, 0.6], [5.4, 0.16, 0.3]]),
    // Cada nota soa e some: somadas, viravam barulho no alto-falante do celular.
    linha: (i, t) => toca(NOTAS[(i + giro) % NOTAS.length] ?? 440, 0.085, 4, t, [[1, 1, 1], [2, 0.25, 0.5], [3.01, 0.08, 0.25]]),
    fecha: (t) => toca(73.42, 0.26, 9, t, [[1, 1, 1], [2, 0.5, 0.9], [3, 0.25, 0.7], [4, 0.16, 0.6]]),
    fala(id, t) {
      const audio = op.vozes.get(id);
      if (!audio) return 0;
      const s = ctx.createBufferSource();
      s.buffer = audio;
      s.connect(voz);
      s.start(t);
      musica.gain.setTargetAtTime(0.5, t, 0.25);
      musica.gain.setTargetAtTime(1, t + audio.duration, 0.9);
      return audio.duration;
    },
    sai(t) {
      dosOuvidos?.gain.setTargetAtTime(0, t, 2);
      geral.gain.setTargetAtTime(0, t, 3);
    },
  };
}
