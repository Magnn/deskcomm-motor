/**
 * A rodada da saúde da operação: mede, compara com os avisos abertos e avisa só a MUDANÇA.
 *
 *  - Sinal novo → abre o aviso na Central (kind `other`, título "Operação: …") e manda e-mail a quem administra e
 *    mensagem ao WhatsApp da equipe. Um aviso por sinal: enquanto continuar verdadeiro, não repete.
 *  - Sinal que sumiu → fecha o aviso com quanto durou e avisa que voltou: o dono precisa saber que pode parar de olhar.
 *  - Sinal que voltou menos de 1 h depois de fechar não reabre (número no limite da hora piscaria de 5 em 5 minutos).
 *
 * O laço de retorno é o próprio fechamento: aviso que só some no clique vira lista que ninguém lê. As horas entre
 * abrir e fechar entram no placar semanal como "horas de pane".
 *
 * Pura: banco e envio entram por `DepsDaRodada`.
 */
import { avaliar, textoDaVolta, type Alerta, type Medicao } from "./sinais";

/** Quanto tempo um aviso fechado segura a reabertura do mesmo sinal. */
export const QUARENTENA_DA_REABERTURA_MS = 60 * 60_000;

export interface AvisoDaOperacao {
  id: string;
  titulo: string;
  status: "open" | "ack" | "resolved";
  abertoEm: Date;
  resolvidoEm: Date | null;
}

export interface DepsDaRodada {
  organizacoes(): Promise<string[]>;
  medir(organizationId: string): Promise<Medicao>;
  /** Os avisos "Operação:" abertos e os fechados na última hora. */
  avisos(organizationId: string): Promise<AvisoDaOperacao[]>;
  abrir(organizationId: string, alerta: Alerta): Promise<void>;
  fechar(organizationId: string, id: string, nota: string): Promise<void>;
  avisarEquipe(organizationId: string, assunto: string, corpo: string): Promise<void>;
  clock(): Date;
  log: { warn(msg: string, dados?: Record<string, unknown>): void };
}

export interface ResultadoDaRodada {
  organizacoes: number;
  abertos: number;
  fechados: number;
}

export async function rodarSaudeDaOperacao(deps: DepsDaRodada): Promise<ResultadoDaRodada> {
  const resultado: ResultadoDaRodada = { organizacoes: 0, abertos: 0, fechados: 0 };
  for (const org of await deps.organizacoes()) {
    resultado.organizacoes += 1;
    try {
      const agora = deps.clock();
      const alertas = avaliar(await deps.medir(org));
      const avisos = await deps.avisos(org);
      const abertos = avisos.filter((a) => a.status !== "resolved");
      const verdadeiros = new Set(alertas.map((a) => a.titulo));

      for (const alerta of alertas) {
        if (abertos.some((a) => a.titulo === alerta.titulo)) continue;
        const emQuarentena = avisos.some(
          (a) => a.titulo === alerta.titulo && a.resolvidoEm && agora.getTime() - a.resolvidoEm.getTime() < QUARENTENA_DA_REABERTURA_MS,
        );
        if (emQuarentena) continue;
        await deps.abrir(org, alerta);
        await deps.avisarEquipe(org, alerta.titulo, alerta.corpo);
        resultado.abertos += 1;
      }

      for (const aviso of abertos) {
        if (verdadeiros.has(aviso.titulo)) continue;
        const nota = textoDaVolta(aviso.titulo, aviso.abertoEm, agora);
        await deps.fechar(org, aviso.id, nota);
        await deps.avisarEquipe(org, nota, nota);
        resultado.fechados += 1;
      }
    } catch (err) {
      // Uma organização com problema não cala a vigia das outras.
      deps.log.warn("saúde da operação: rodada da organização falhou", { org, erro: err instanceof Error ? err.message : String(err) });
    }
  }
  return resultado;
}
