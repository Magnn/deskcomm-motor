/**
 * Leitura grátis do comprovante de Pix: OCR local (Tesseract, na imagem do worker) antes do modelo de visão pago.
 * 30/11/2026: a cota da visão acabou, as reservas recusaram, e cada comprovante levou ~4 min para ser lido — o turno
 * do pagamento respondeu antes da leitura e a venda escapou. O comprovante é texto impresso: OCR resolve, de graça.
 * Só vale quando o texto traz o ID do Pix e um valor só; o resto (foto, comprovante embolado) segue para a visão.
 */
import { execFile } from "node:child_process";

import { idDoPix } from "@/lib/pagamentos/comprovante-pix";
import { valoresDitos } from "@/lib/preco/valor-do-extra";

const TEMPO_MAXIMO_MS = 20_000;

/** O texto da imagem pelo Tesseract, ou `null` (binário ausente, erro, tempo esgotado). Nunca lança. */
export function ocrDaImagem(imagem: Buffer): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const filho = execFile(
        "tesseract",
        ["stdin", "stdout", "-l", "por", "--psm", "6"],
        { timeout: TEMPO_MAXIMO_MS, maxBuffer: 1024 * 1024, encoding: "utf8" },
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

/** O texto que vira `media_derived_text` quando o OCR basta para conferir o Pix; senão `null` (vai para a visão). Pura. */
export function textoDoComprovantePorOcr(ocr: string | null): string | null {
  if (!ocr) return null;
  const texto = ocr.replace(/\s+/g, " ").trim();
  if (idDoPix(texto) === null) return null;
  const valores = new Set(valoresDitos(texto).filter((v) => v > 0));
  if (valores.size !== 1) return null;
  return `O cliente enviou um comprovante de Pix. Texto lido da imagem: ${texto}`.slice(0, 4000);
}
