/**
 * Leitura grátis do comprovante de Pix: OCR local (Tesseract, na imagem do worker) antes do modelo de visão pago.
 * 30/11/2026: a cota da visão acabou, as reservas recusaram, e cada comprovante levou ~4 min para ser lido — o turno
 * do pagamento respondeu antes da leitura e a venda escapou. O comprovante é texto impresso: OCR resolve, de graça.
 * Só vale quando o texto traz o ID do Pix e um valor só; o resto (foto, comprovante embolado) segue para a visão.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { dataImpressa, idDoPix, pareceComprovante } from "@/lib/pagamentos/comprovante-pix";
import { valoresDitos } from "@/lib/preco/valor-do-extra";

const TEMPO_MAXIMO_MS = 20_000;

/** O texto da imagem pelo Tesseract, ou `null` (binário ausente, erro, tempo esgotado). Nunca lança. */
export function ocrDaImagem(imagem: Buffer): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const filho = execFile(
        "tesseract",
        ["stdin", "stdout", "-l", "por", "--psm", "6"],
        // Uma thread por leitura: com várias, os processos disputam o processador. Medido em 24/12/2026, quatro comprovantes
        // juntos: três estouravam os 20 s; com uma thread, os quatro saem em menos de 2 s.
        { timeout: TEMPO_MAXIMO_MS, maxBuffer: 1024 * 1024, encoding: "utf8", env: { ...process.env, OMP_THREAD_LIMIT: "1" } },
        (err, stdout) => resolve(err ? null : stdout),
      );
      filho.on("error", () => resolve(null));
      filho.stdin?.on("error", () => resolve(null));
      filho.stdin?.end(imagem);
    } catch {
      resolve(null);
    }
  });
}

/**
 * O texto da 1ª página de um PDF sem camada de texto: pdftoppm (poppler) rasteriza e o Tesseract lê. 02/12/2026: um
 * comprovante Pix em PDF-imagem ia direto à visão paga, que estava sobrecarregada, e ficou sem leitura. `null` quando
 * falta binário, dá erro ou passa do tempo. Nunca lança.
 */
export async function ocrDoPdf(pdf: Buffer): Promise<string | null> {
  let pasta: string | null = null;
  try {
    pasta = await mkdtemp(join(tmpdir(), "comprovante-"));
    const entrada = join(pasta, "c.pdf");
    const saida = join(pasta, "p");
    await writeFile(entrada, pdf);
    const ok = await new Promise<boolean>((resolve) => {
      const filho = execFile(
        "pdftoppm",
        ["-png", "-r", "200", "-f", "1", "-l", "1", "-singlefile", entrada, saida],
        { timeout: TEMPO_MAXIMO_MS },
        (err) => resolve(!err),
      );
      filho.on("error", () => resolve(false));
    });
    if (!ok) return null;
    return await ocrDaImagem(await readFile(`${saida}.png`));
  } catch {
    return null;
  } finally {
    if (pasta) await rm(pasta, { recursive: true, force: true }).catch(() => {});
  }
}

/** O texto que vira `media_derived_text` quando o OCR basta para conferir o Pix; senão `null` (vai para a visão). Pura. */
export function textoDoComprovantePorOcr(ocr: string | null): string | null {
  if (!ocr) return null;
  const texto = ocr.replace(/\s+/g, " ").trim();
  if (idDoPix(texto) === null) return null;
  const valores = new Set(valoresDitos(texto).filter((v) => v > 0));
  if (valores.size !== 1) return null;
  return `O cliente enviou um comprovante de Pix. Texto lido da imagem: ${texto}`.slice(0, 4000);
}

/**
 * O texto do OCR para quando a visão falha: comprovante com um valor só e a data e a hora impressas, mesmo com o ID do Pix
 * mal lido ("EO856…" no lugar de "E0856…"). A conferência já aceita comprovante sem ID, e exige o valor cobrado na conversa.
 * 23/12/2026: a visão ficou sem cota e comprovantes que o OCR tinha lido foram descartados só por causa do ID. Pura.
 */
export function textoDeReservaDoOcr(ocr: string | null): string | null {
  if (!ocr) return null;
  const texto = ocr.replace(/\s+/g, " ").trim();
  if (!pareceComprovante(texto) || dataImpressa(texto) === null) return null;
  if (new Set(valoresDitos(texto).filter((v) => v > 0)).size !== 1) return null;
  return `O cliente enviou um comprovante de Pix. Texto lido da imagem: ${texto}`.slice(0, 4000);
}
