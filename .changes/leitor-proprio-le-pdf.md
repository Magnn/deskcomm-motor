---
impacto: nada_mudou
secao: corrigido
titulo: O leitor próprio de comprovantes também lê PDF sem texto, antes da visão paga
---

O OCR local (Tesseract) só lia comprovantes em imagem; um comprovante em PDF sem camada de texto ia direto ao modelo de
visão pago. Agora a primeira página do PDF vira imagem (poppler) e o leitor próprio tenta primeiro; só o que ele não
confere (ID do Pix e um valor) segue para a visão. A imagem do worker ganha o pacote `poppler-utils`.
