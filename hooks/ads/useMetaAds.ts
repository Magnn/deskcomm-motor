"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { AnuncioComparado } from "@/lib/anuncio/comparacao-por-anuncio";
import type { Ficha } from "@/lib/piloto/ficha";
import type { ModoDoPiloto } from "@/lib/piloto/modo";
import type { PublicoEMomento } from "@/lib/anuncio/publico-e-momento";
import type { ResumoDaConta } from "@/lib/anuncio/resumo-da-conta";
import type { CapacidadeDeHoje } from "@/lib/anuncio/capacidade-de-hoje";
import type { MetaErrada } from "@/lib/anuncio/conferencia-de-meta";
import type { DecisaoDoDia, MudancaNaCampanha } from "@/lib/anuncio/decisao-do-dia";
import type { NotaDoEvento } from "@/lib/plataformas-de-anuncio/meta/qualidade-do-conjunto";
import { apiClient } from "@/lib/api/client";
import type { ContaDeAnuncio, LinhaDeCampanha } from "@/lib/plataformas-de-anuncio/types";

/**
 * Os dois hooks da tela de Meta Ads.
 *
 * ─── Por que `retry: false` nos dois ────────────────────────────────────────
 *
 * Cada tentativa custa cota na plataforma — 2 chamadas por leitura de campanhas
 * (o endpoint de insights não traz `effective_status`, então status vem de uma
 * segunda requisição). O react-query re-tentaria 3 vezes por padrão, e uma
 * falha de token — que NENHUMA tentativa consertaria — viraria 6 chamadas
 * gastas para chegar à mesma mensagem. A conta sondada está em
 * `development_access`, onde a cota é justa.
 *
 * ─── Por que `staleTime: 0` e nada de refetch automático ────────────────────
 *
 * A tela promete leitura sob demanda: o botão se chama "Atualizar" e é o único
 * gatilho. `refetchOnWindowFocus` ligado faria a tabela se atualizar sozinha ao
 * voltar de outra aba — gastando cota que o operador não pediu para gastar, e
 * mudando números embaixo do olho de quem estava comparando duas linhas.
 */

export interface ContasResposta {
  contas: ContaDeAnuncio[];
  conta_padrao: string | null;
}

export interface CampanhasResposta {
  campanhas: LinhaDeCampanha[];
  periodo: { from: string; to: string };
  account_id: string;
  lido_em: string;
  /**
   * Ressalvas da leitura, para a tabela poder explicar uma coluna vazia.
   *
   * Vazio é o caminho normal. Quando vem preenchido, o número que falta é
   * AUSENTE (a plataforma recusou o campo), e não zero — a tabela mostra o
   * motivo no hover do "—" em vez de deixar a célula sem explicação.
   */
  avisos: string[];
}

/** As contas alcançadas pelo token. Muda raramente — daí o `staleTime` alto. */
export function useMetaAdAccounts(enabled: boolean) {
  return useQuery({
    queryKey: ["ads", "meta", "accounts"],
    queryFn: async () => apiClient.get<{ data: ContasResposta }>("/api/v1/ads/meta/accounts"),
    enabled,
    // 5 minutos: a lista de contas de um token não muda durante uma sessão de
    // trabalho, e recarregá-la a cada troca de período gastaria cota à toa.
    staleTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

interface ParametrosDeCampanhas {
  contaId: string | null;
  de: string;
  ate: string;
}

/**
 * A tabela do período.
 *
 * `enabled` só quando há conta escolhida: sem ela a rota devolveria 422 de
 * validação, e um erro de parâmetro apareceria na tela como se fosse problema da
 * plataforma.
 */
export function useMetaCampaigns({ contaId, de, ate }: ParametrosDeCampanhas) {
  return useQuery({
    queryKey: ["ads", "meta", "campaigns", contaId, de, ate],
    queryFn: async () => {
      const qs = new URLSearchParams({ account_id: contaId as string, from: de, to: ate });
      return apiClient.get<{ data: CampanhasResposta }>(`/api/v1/ads/meta/campaigns?${qs}`, {
        // ⚠️ OBRIGATÓRIO, não afinação. O `DEFAULT_TIMEOUT_MS` do apiClient é
        // 10s, e esta rota espera DUAS chamadas à plataforma cujo teto próprio
        // (`TEMPO_LIMITE_MS` em `insights.ts`) já é 20s cada. Com o padrão, uma
        // conta grande abortaria no cliente enquanto o servidor ainda esperava
        // — e o operador leria "erro de rede" numa leitura que ia dar certo,
        // depois de ela ter gasto a cota do mesmo jeito.
        timeoutMs: 45_000,
      });
    },
    enabled: Boolean(contaId),
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export interface ResumoResposta extends ResumoDaConta {
  campeoes: (ResumoDaConta["campeoes"][number] & { miniatura: string | null })[];
  decisao: DecisaoDoDia;
  mudancas: MudancaNaCampanha[];
  capacidade: CapacidadeDeHoje | null;
  pixel: NotaDoEvento[] | null;
  metas_erradas: MetaErrada[];
  periodo: { from: string; to: string };
  periodo_anterior: { from: string; to: string };
  account_id: string;
  lido_em: string;
}

/** O topo da tela: números do período contra o anterior, o que roda e quem vende. */
export function useMetaResumo({ contaId, de, ate, moeda }: ParametrosDeCampanhas & { moeda?: string }) {
  return useQuery({
    queryKey: ["ads", "meta", "resumo", contaId, de, ate, moeda],
    queryFn: async () => {
      const qs = new URLSearchParams({ account_id: contaId as string, from: de, to: ate, ...(moeda ? { moeda } : {}) });
      // Mesma razão do timeout das campanhas: várias leituras da plataforma por pedido.
      return apiClient.get<{ data: ResumoResposta }>(`/api/v1/ads/meta/resumo?${qs}`, { timeoutMs: 45_000 });
    },
    enabled: Boolean(contaId),
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export interface PublicoResposta extends PublicoEMomento {
  periodo: { from: string; to: string };
  fuso: string;
  lido_em: string;
}

/** Quem compra e quando: idade, hora, dia da semana e dia do mês. */
export function useMetaPublico({ contaId, de, ate }: ParametrosDeCampanhas) {
  return useQuery({
    queryKey: ["ads", "meta", "publico", contaId, de, ate],
    queryFn: async () => {
      const qs = new URLSearchParams({ account_id: contaId as string, from: de, to: ate });
      // Duas leituras quebradas da plataforma: mesmo teto das outras.
      return apiClient.get<{ data: PublicoResposta }>(`/api/v1/ads/meta/publico?${qs}`, { timeoutMs: 45_000 });
    },
    enabled: Boolean(contaId),
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export interface AnunciosComparadosResposta {
  anuncios: AnuncioComparado[];
  recente: { from: string; to: string };
  lido_em: string;
}

/** Cada anúncio: período todo × últimos 14 dias. Não depende do período escolhido na tela. */
export function useMetaAnunciosComparados(contaId: string | null) {
  return useQuery({
    queryKey: ["ads", "meta", "anuncios-comparados", contaId],
    queryFn: async () =>
      apiClient.get<{ data: AnunciosComparadosResposta }>(
        `/api/v1/ads/meta/anuncios-comparados?${new URLSearchParams({ account_id: contaId as string })}`,
        { timeoutMs: 45_000 },
      ),
    enabled: Boolean(contaId),
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export interface PilotoResposta {
  modo: ModoDoPiloto;
  carta: boolean;
  laboratorio: boolean;
  teto_diario_cents: number | null;
  /** O copiloto só liga com a taxa de acerto medida (`lib/piloto/copiloto.ts`). */
  copiloto: { liberado: boolean; frase: string };
  /** O diário de testes do laboratório (fase 4); os fechados com aprendizado são a biblioteca. */
  testes: {
    anuncio_original_nome: string | null; estado: string; hipotese: string; regra_de_parada: string; aprendizado: string | null;
    no_ar_em: string | null; encerrado_em: string | null; created_at: string; numeros: Record<string, unknown>;
    criativos: { codigo: string; nome: string | null } | null;
  }[];
  ficha: { dia: string; conta_id: string; texto: string; ficha: Ficha; created_at: string } | null;
  linha_do_tempo: {
    ocorrido_em: string; evento: string; objeto_nome: string | null; autor: string | null; aplicativo: string | null;
    antes: string | null; depois: string | null; detalhe: Record<string, unknown>;
  }[];
  decisoes: {
    id: string; dia: string; objeto_tipo: string; objeto_nome: string | null; acao: string; motivo: string; avaliada_em: string | null; acertou: boolean | null;
    executada_em: string | null; recusada_em: string | null; motivo_da_recusa: string | null; desfeita_em: string | null; erro_da_execucao: string | null;
    pode_desfazer: boolean;
  }[];
}

/** O piloto de tráfego: modo, ficha do dia, linha do tempo e decisões (`/api/v1/ads/piloto`). */
export function usePilotoDeTrafego() {
  return useQuery({
    queryKey: ["ads", "piloto"],
    queryFn: async () => apiClient.get<{ data: PilotoResposta }>("/api/v1/ads/piloto"),
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export function useAlterarPiloto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (entrada: { modo?: ModoDoPiloto; carta?: boolean; laboratorio?: boolean; teto_diario_cents?: number | null }) =>
      apiClient.patch<{ data: { modo: ModoDoPiloto; carta: boolean; laboratorio: boolean } }>("/api/v1/ads/piloto", entrada),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ads", "piloto"] }),
  });
}

/** Copiloto: aprovar (executa na Meta), recusar (com o motivo) ou desfazer uma proposta do piloto. */
export function useDecidirProposta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (e: { id: string; acao: "aprovar" | "recusar" | "desfazer"; motivo?: string }) =>
      apiClient.post<{ data: { estado: string } }>(`/api/v1/ads/piloto/decisoes/${e.id}`, { acao: e.acao, ...(e.motivo ? { motivo: e.motivo } : {}) }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["ads", "piloto"] }),
  });
}
