"use client";
/**
 * "ACONTECEU?" no Hoje (migration 0987): dias depois da compra, um toque diz se o trabalho deu resultado.
 *
 * "Sim" abre uma frase opcional e a autorização de mostrar sem o nome — a história vai para a empresa publicar
 * (aba Depoimentos), nunca direto para a página. "Ainda não" acolhe e leva à conversa. Regras em
 * `lib/area-do-cliente/relatos.ts`.
 */
import * as React from "react";

import { TEXTO_MAXIMO } from "@/lib/area-do-cliente/relatos";

import { BotaoIrParaAba } from "./_abas";
import { postarJson } from "./_circulo";
import { type TextosDaArea } from "./_client";
import { BOTAO, BOTAO_CONTORNO, CARTAO, SERIF, SOBRETITULO, TEXTO_SUAVE } from "./_tema";

export interface TextosDoAconteceu {
  sobretitulo: string;
  pergunta: string;
  sim: string;
  aindaNao: string;
  conte: string;
  conteExemplo: string;
  autorizo: string;
  guardar: string;
  guardando: string;
  obrigado: string;
  tempo: string;
  conversar: string;
}

type Passo = "pergunta" | "contar" | "obrigado" | "ainda_nao";

export function Aconteceu({ slug, compraId, produto, cor, ta, tx }: { slug: string; compraId: string; produto: string; cor: string; ta: TextosDoAconteceu; tx: TextosDaArea }) {
  const [passo, setPasso] = React.useState<Passo>("pergunta");
  const [texto, setTexto] = React.useState("");
  const [autorizo, setAutorizo] = React.useState(false);
  const [ocupado, setOcupado] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  const enviar = async (aconteceu: boolean) => {
    setOcupado(true);
    setErro(null);
    const r = await postarJson(`/api/v1/area/publica/${slug}/aconteceu`, { compra_id: compraId, aconteceu, texto: texto.trim(), pode_mostrar: autorizo }, tx);
    setOcupado(false);
    if (!r.ok) return setErro(r.mensagem);
    setPasso(aconteceu ? "obrigado" : "ainda_nao");
  };

  return (
    <section className={CARTAO} data-testid="area-aconteceu" aria-live="polite">
      <p className={SOBRETITULO}>{ta.sobretitulo}</p>
      {passo === "pergunta" ? (
        <>
          <h2 className={`${SERIF} mt-2 text-[24px] leading-snug`}>{ta.pergunta.replace("{produto}", produto)}</h2>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button type="button" className={BOTAO} style={{ background: cor, color: "#1b1433" }} onClick={() => setPasso("contar")}>
              {ta.sim}
            </button>
            <button type="button" className={BOTAO_CONTORNO} style={{ borderColor: cor, color: cor }} disabled={ocupado} onClick={() => void enviar(false)}>
              {ta.aindaNao}
            </button>
          </div>
        </>
      ) : null}
      {passo === "contar" ? (
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void enviar(true);
          }}
        >
          <label className="block text-[15px] font-semibold text-[#efe7f7]">
            {ta.conte}
            <textarea
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={TEXTO_MAXIMO}
              rows={3}
              placeholder={ta.conteExemplo}
              className="mt-2 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-[16px] font-normal text-[#efe7f7] placeholder:text-[#8f86a6]"
            />
          </label>
          {texto.trim().length >= 3 ? (
            <label className="mt-3 flex min-h-11 items-start gap-3 text-[14px] leading-snug text-[#c3bad3]">
              <input type="checkbox" checked={autorizo} onChange={(e) => setAutorizo(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[#e2c47a]" />
              {ta.autorizo}
            </label>
          ) : null}
          <button type="submit" disabled={ocupado} className={`mt-4 w-full ${BOTAO}`} style={{ background: cor, color: "#1b1433" }}>
            {ocupado ? ta.guardando : ta.guardar}
          </button>
        </form>
      ) : null}
      {passo === "obrigado" ? <p className={`${SERIF} mt-2 text-[22px] leading-snug`}>{ta.obrigado}</p> : null}
      {passo === "ainda_nao" ? (
        <>
          <p className={`mt-2 ${TEXTO_SUAVE}`}>{ta.tempo}</p>
          <BotaoIrParaAba aba="conversa" className={`mt-4 w-full ${BOTAO_CONTORNO}`} style={{ borderColor: cor, color: cor }}>
            {ta.conversar}
          </BotaoIrParaAba>
        </>
      ) : null}
      {erro ? (
        <p role="alert" className="mt-3 text-sm text-[#f3b2a4]">
          {erro}
        </p>
      ) : null}
    </section>
  );
}
