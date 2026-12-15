/**
 * O LIMITE VALE PARA A ESPERA PELO PROVEDOR, NÃO PARA O PASSO INTEIRO.
 *
 * O `timeout.stepMs` do AI SDK (7.0.x) liga o relógio antes da ida ao modelo e só o desliga depois
 * de `executeTools` — a execução das ferramentas conta. Com o ritmo "humano" (`lib/ritmo/tipos.ts`),
 * `send_message` dorme 5–55 s entre os balões de propósito, e três balões longos passam dos 90 s.
 * Medido em 15/12/2026: ~70 turnos/dia cortados assim desde 02/12 (423 de 462 já tinham mandado
 * balões), quase sempre no balão da oferta; o resto do turno (nota, depoimentos, etapa) ia para a
 * refeitura ou se perdia.
 *
 * Aqui o relógio cerca só `doGenerate`. O erro é o MESMO que o SDK lançava (`TimeoutError`,
 * "Step timeout of Nms exceeded"), então `esgotouOTempo`, a chave reserva e o `llm_calls` seguem
 * iguais para o provedor pendurado — o caso de 04/11 que o limite existe para cobrir.
 */
type ComDoGenerate = { doGenerate: (opcoes: { abortSignal?: AbortSignal }) => Promise<unknown> };

export function comLimiteDeEspera<M>(modelo: M, ms: number): M {
  if (typeof modelo !== 'object' || modelo === null || typeof (modelo as Partial<ComDoGenerate>).doGenerate !== 'function') {
    return modelo;
  }
  const alvo = modelo as unknown as ComDoGenerate;
  const doGenerate: ComDoGenerate['doGenerate'] = async (opcoes) => {
    const relogio = new AbortController();
    const id = setTimeout(
      () => relogio.abort(new DOMException(`Step timeout of ${ms}ms exceeded`, 'TimeoutError')),
      ms,
    );
    const sinal = opcoes.abortSignal ? AbortSignal.any([opcoes.abortSignal, relogio.signal]) : relogio.signal;
    try {
      return await alvo.doGenerate.call(alvo, { ...opcoes, abortSignal: sinal });
    } catch (err) {
      // O provedor pode embrulhar o abort no próprio erro; quem estourou foi o relógio.
      if (relogio.signal.aborted) throw relogio.signal.reason;
      throw err;
    } finally {
      clearTimeout(id);
    }
  };
  // Proxy, e não cópia: os modelos dos provedores são classes (getters, campos privados).
  return new Proxy(alvo, {
    get(t, p) {
      if (p === 'doGenerate') return doGenerate;
      const v = Reflect.get(t, p, t);
      return typeof v === 'function' ? v.bind(t) : v;
    },
  }) as unknown as M;
}
