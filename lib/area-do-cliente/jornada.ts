/**
 * A JORNADA NO APP (20/12/2026): o estado de cada cliente hoje e o funil por semana de entrada.
 *
 * Por que existe: o funil do painel soma o período inteiro, e um número somado não diz se a mudança de ontem
 * ajudou. Medido nos 30 dias até 20/12: quem revelou a carta voltou outro dia em 55% dos casos (27 de 49); quem
 * não revelou, em 16% (10 de 63); e 2 de 110 ligaram o aviso no celular. Os ESTADOS dizem onde cada cliente está
 * parada agora; as COORTES (pessoas agrupadas pela semana da primeira entrada) dizem se as que entraram esta semana
 * andam melhor que as da semana passada. É a primeira camada dos "indicadores que agem sozinhos": por enquanto só
 * mede. As ações de cada estado vêm depois, com o teto de um aviso por dia.
 *
 * Datas são DIAS no fuso da organização ("2026-12-20"), já convertidos pela leitura. Puro.
 */

export interface FatosDaCliente {
  contact_id: string;
  nome: string | null;
  /** Último convite para o app (ISO); `null` = nunca recebeu link. */
  convite_em: string | null;
  /** Dia da primeira entrada de sempre; `null` = nunca entrou. */
  primeira_entrada: string | null;
  /** Dias distintos com alguma ação no app (fora o convite, que é a casa que cria). */
  dias_ativos: readonly string[];
  /** Dias distintos em que revelou a carta do dia. */
  dias_com_carta: readonly string[];
  /** Dias distintos em que escreveu no diário. */
  dias_com_diario: readonly string[];
  /** Tem aviso no celular ligado agora. */
  aviso_ligado: boolean;
  /** Dias distintos com pagamento. */
  dias_com_compra: readonly string[];
  /** Pagou alguma vez, em qualquer data (as listas acima só cobrem a janela da leitura). */
  comprou_alguma_vez: boolean;
}

/**
 * Na ordem em que um vence o outro. A ordem segue o que destrava o próximo passo:
 *   1. quem acabou de comprar não recebe nada de venda;
 *   2. quem não entrou, parou ou esfriou não está no app para ver nada lá dentro;
 *   3. sem carta revelada não existe hábito (é ela que segura: 55% contra 16%);
 *   4. engajada sem compra vem antes do aviso porque a vitrine age dentro do app, sem aviso nenhum;
 *   5. sem aviso, "sequência em risco" e "ritual pela metade" não têm como chamar ninguém: o aviso vem antes.
 */
export const ESTADOS_NO_APP = [
  "compradora_recente",
  "convidada_nao_entrou",
  "parada",
  "esfriando",
  "entrou_nao_revelou",
  "engajada_sem_compra",
  "revelou_sem_aviso",
  "sequencia_em_risco",
  "ritual_pela_metade",
  "em_dia",
] as const;
export type EstadoNoApp = (typeof ESTADOS_NO_APP)[number];

const DIA_MS = 86_400_000;

/** Dias de calendário entre dois dias "AAAA-MM-DD" (b − a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DIA_MS);
}

export function somarDias(dia: string, n: number): string {
  return new Date(Date.parse(`${dia}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);
}

const ultimo = (dias: readonly string[]): string | null => (dias.length ? [...dias].sort().at(-1)! : null);

/** `hoje` é o dia no fuso da organização. */
export function estadoNoApp(f: FatosDaCliente, hoje: string): EstadoNoApp {
  const ultimaCompra = ultimo(f.dias_com_compra);
  if (ultimaCompra && diasEntre(ultimaCompra, hoje) < 7) return "compradora_recente";
  if (!f.primeira_entrada) return "convidada_nao_entrou";

  const ultimoDia = ultimo(f.dias_ativos) ?? f.primeira_entrada;
  const parada = diasEntre(ultimoDia, hoje);
  if (parada >= 7) return "parada";
  if (parada >= 3) return "esfriando";

  const cartas = new Set(f.dias_com_carta);
  if (cartas.size === 0) return "entrou_nao_revelou";
  if (cartas.size >= 3 && !f.comprou_alguma_vez) return "engajada_sem_compra";
  if (!f.aviso_ligado) return "revelou_sem_aviso";
  if (!cartas.has(hoje)) return cartas.has(somarDias(hoje, -1)) ? "sequencia_em_risco" : "em_dia";
  return f.dias_com_diario.includes(hoje) ? "em_dia" : "ritual_pela_metade";
}

export interface ContagemDoEstado {
  estado: EstadoNoApp;
  pessoas: number;
  /** As primeiras, para a equipe abrir a ficha; as que ficaram há mais tempo no estado aparecem antes. */
  exemplos: Array<{ contact_id: string; nome: string | null }>;
}

export function contarEstados(fatos: readonly FatosDaCliente[], hoje: string, exemplos = 20): ContagemDoEstado[] {
  const por = new Map<EstadoNoApp, FatosDaCliente[]>(ESTADOS_NO_APP.map((e) => [e, []]));
  for (const f of fatos) por.get(estadoNoApp(f, hoje))!.push(f);
  return ESTADOS_NO_APP.map((estado) => {
    const quem = por.get(estado)!;
    const ordenadas = [...quem].sort((a, b) => (ultimo(a.dias_ativos) ?? "").localeCompare(ultimo(b.dias_ativos) ?? ""));
    return { estado, pessoas: quem.length, exemplos: ordenadas.slice(0, exemplos).map((f) => ({ contact_id: f.contact_id, nome: f.nome })) };
  });
}

/** Um passo da coorte: quantas fizeram (`sim`) entre as que já tiveram tempo de fazer (`base`). */
export interface Taxa {
  sim: number;
  base: number;
}

export interface Coorte {
  /** Segunda-feira da semana da primeira entrada. */
  semana: string;
  entraram: number;
  revelou_no_1o_dia: Taxa;
  voltou_no_dia_seguinte: Taxa;
  voltou_em_7_dias: Taxa;
  aviso_ligado: Taxa;
  /** Comprou DEPOIS do dia da entrada: o link do app sai quando ela paga, e aquela compra não conta. */
  comprou_depois_em_14_dias: Taxa;
}

export function segundaDaSemana(dia: string): string {
  const dow = new Date(`${dia}T00:00:00Z`).getUTCDay(); // 0 = domingo
  return somarDias(dia, -((dow + 6) % 7));
}

/**
 * As coortes das últimas `semanas` semanas, da mais nova para a mais velha. A `base` de cada passo só conta quem já
 * teve o prazo inteiro: quem entrou hoje não entra na base de "voltou no dia seguinte" — senão a semana corrente
 * pareceria sempre pior e o número enganaria justo quando se quer ler o efeito de uma mudança.
 */
export function coortes(fatos: readonly FatosDaCliente[], hoje: string, semanas = 8): Coorte[] {
  const inicio = somarDias(segundaDaSemana(hoje), -7 * (semanas - 1));
  const porSemana = new Map<string, FatosDaCliente[]>();
  for (const f of fatos) {
    if (!f.primeira_entrada || f.primeira_entrada < inicio || f.primeira_entrada > hoje) continue;
    const s = segundaDaSemana(f.primeira_entrada);
    porSemana.set(s, [...(porSemana.get(s) ?? []), f]);
  }
  const lista: Coorte[] = [];
  for (let i = 0; i < semanas; i++) {
    const semana = somarDias(inicio, 7 * i);
    const quem = porSemana.get(semana) ?? [];
    const taxa = (prazo: number, fez: (f: FatosDaCliente, d0: string) => boolean): Taxa => {
      const base = quem.filter((f) => diasEntre(f.primeira_entrada!, hoje) > prazo);
      return { sim: base.filter((f) => fez(f, f.primeira_entrada!)).length, base: base.length };
    };
    const entre = (dias: readonly string[], d0: string, de: number, ate: number) =>
      dias.some((d) => {
        const n = diasEntre(d0, d);
        return n >= de && n <= ate;
      });
    lista.push({
      semana,
      entraram: quem.length,
      revelou_no_1o_dia: taxa(0, (f, d0) => f.dias_com_carta.includes(d0)),
      voltou_no_dia_seguinte: taxa(1, (f, d0) => f.dias_ativos.includes(somarDias(d0, 1))),
      voltou_em_7_dias: taxa(7, (f, d0) => entre(f.dias_ativos, d0, 1, 7)),
      // O aviso é o estado de agora, não a data em que ligou: vale para toda coorte, sem prazo.
      aviso_ligado: { sim: quem.filter((f) => f.aviso_ligado).length, base: quem.length },
      comprou_depois_em_14_dias: taxa(14, (f, d0) => entre(f.dias_com_compra, d0, 1, 14)),
    });
  }
  return lista.reverse();
}
