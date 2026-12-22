/**
 * O ENVIO EM PEDAÇOS do vídeo gravado (fase 2 do Estúdio): o navegador manda o arquivo direto ao produtor, em pedaços
 * de 8 MB, cada um dizendo onde começa. Numa internet que cai, o envio não recomeça do zero: pergunta ao produtor
 * quanto já chegou e segue dali. Depois de algumas falhas seguidas, para e deixa a pessoa continuar com um toque — o
 * arquivo segue na memória da página. O transporte é injetável para o teste.
 */
export const TAMANHO_DO_PEDACO = 8 * 1024 * 1024;

export interface RespostaDoProdutor {
  status: number;
  corpo: { recebidos?: number; pronto?: boolean; erro?: string };
}

export interface Transporte {
  /** PUT de um pedaço; `progresso` recebe os bytes deste pedaço que já subiram. */
  mandar(endereco: string, pedaco: Blob, inicio: number, total: number, progresso: (bytes: number) => void): Promise<RespostaDoProdutor>;
  /** Quanto o produtor já tem. */
  perguntar(endereco: string): Promise<RespostaDoProdutor>;
}

export class EnvioParado extends Error {
  constructor(
    message: string,
    readonly recebidos: number,
    /** `false` quando não adianta continuar (venceu, arquivo recusado): é preciso começar outro envio. */
    readonly retomavel: boolean,
  ) {
    super(message);
  }
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Manda `arquivo` a partir de `desde` (o que o produtor já tem). Resolve quando o último pedaço fecha o envio; rejeita
 * com `EnvioParado` depois de `tentativas` falhas seguidas, dizendo quanto já chegou.
 */
export async function enviarEmPedacos(
  endereco: string,
  arquivo: Blob,
  t: Transporte,
  aoProgresso: (enviados: number) => void,
  { desde = 0, tentativas = 4, pausaMs = 1500 }: { desde?: number; tentativas?: number; pausaMs?: number } = {},
): Promise<void> {
  const total = arquivo.size;
  let enviados = desde;
  let falhas = 0;
  while (enviados < total) {
    const fim = Math.min(enviados + TAMANHO_DO_PEDACO, total);
    let r: RespostaDoProdutor | null = null;
    try {
      r = await t.mandar(endereco, arquivo.slice(enviados, fim), enviados, total, (b) => aoProgresso(enviados + b));
    } catch {
      r = null;
    }
    if (r && r.status === 201) {
      aoProgresso(total);
      return;
    }
    if (r && r.status === 200 && typeof r.corpo.recebidos === "number") {
      enviados = r.corpo.recebidos;
      falhas = 0;
      aoProgresso(enviados);
      continue;
    }
    if (r && (r.status === 410 || r.status === 400)) throw new EnvioParado(r.corpo.erro ?? "O envio foi recusado.", enviados, false);
    // Caiu, ou o pedaço não encaixou (409): pergunta onde o produtor parou e segue dali.
    falhas += 1;
    if (falhas >= tentativas) throw new EnvioParado("A conexão caiu.", enviados, true);
    await espera(pausaMs * falhas);
    try {
      const q = await t.perguntar(endereco);
      if (q.status === 410) throw new EnvioParado(q.corpo.erro ?? "O envio venceu.", enviados, false);
      if (typeof q.corpo.recebidos === "number") enviados = q.corpo.recebidos;
    } catch (err) {
      if (err instanceof EnvioParado) throw err;
    }
    aoProgresso(enviados);
  }
}

/** Segundos que faltam, pela média desde que este trecho do envio começou. `null` enquanto não há medida. */
export function segundosQueFaltam(enviados: number, total: number, enviadosNoInicio: number, decorridoMs: number): number | null {
  const feito = enviados - enviadosNoInicio;
  if (feito <= 0 || decorridoMs < 1500) return null;
  return Math.ceil((total - enviados) / (feito / (decorridoMs / 1000)));
}

/** Transporte do navegador: XHR, porque é o único que dá o progresso da subida. */
export const transporteDoNavegador: Transporte = {
  mandar: (endereco, pedaco, inicio, total, progresso) =>
    new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open("PUT", endereco);
      x.setRequestHeader("Content-Type", "application/octet-stream");
      x.setRequestHeader("X-Inicio", String(inicio));
      x.setRequestHeader("X-Total", String(total));
      x.upload.onprogress = (ev) => progresso(ev.loaded);
      x.onload = () => {
        let corpo: RespostaDoProdutor["corpo"] = {};
        try {
          corpo = JSON.parse(x.responseText) as RespostaDoProdutor["corpo"];
        } catch {}
        resolve({ status: x.status, corpo });
      };
      x.onerror = () => reject(new Error("rede"));
      x.ontimeout = () => reject(new Error("tempo"));
      x.timeout = 10 * 60_000;
      x.send(pedaco);
    }),
  perguntar: async (endereco) => {
    const r = await fetch(endereco, { cache: "no-store" });
    return { status: r.status, corpo: (await r.json().catch(() => ({}))) as RespostaDoProdutor["corpo"] };
  },
};
