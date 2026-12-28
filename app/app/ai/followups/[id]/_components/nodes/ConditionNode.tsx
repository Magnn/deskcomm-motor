"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Info } from "lucide-react";

import type { RFNode } from "@/lib/followup/graph-mappers";
import { nodeBranches } from "@/lib/followup/graph-schema";
import { Play } from "@/lib/ui/icons";
import { fraseDaCondicao } from "@/lib/followup/vocabulario";
import { useT } from "@/hooks/i18n/useT";
import { useEtapasDoFluxo } from "../EtapasDoFluxo";
import type { ConfigOf } from "../forms/shared";
import { NODE_VISUALS, describeNodeConfig } from "./nodeVisuals";
import { NodeCard } from "./NodeCard";

export function ConditionNode({ id, data, selected }: NodeProps<RFNode>) {
  const t = useT();
  const { nomes } = useEtapasDoFluxo();
  const config = data.config as ConfigOf<"condition">;
  const checks = config.checks || [];
  const combinator = config.combinator || "and";
  const isPerCheck = config.branching === "per_check";

  const logicText =
    combinator === "or"
      ? t("Pelo menos uma das condições é verdadeira")
      : t("Todas as condições são verdadeiras");

  // Visual Idêntico ao AcassIA para o nó Condição binário (Verdadeiro / Não cumprida)
  const customPreview = !isPerCheck ? (
    <div className="flex w-full flex-col gap-2.5 font-sans">
      {/* Box 1: Lógica do combinador + Handle Verdadeiro (Roxo) */}
      <div className="relative rounded-lg border border-dashed border-border-strong bg-surface p-2.5 text-center">
        <p className="text-[12px] font-bold text-text-muted leading-snug">
          {logicText}
        </p>
        <Handle
          type="source"
          id="true"
          position={Position.Right}
          className="!-right-[13.5px] !flex !h-5 !w-5 !items-center !justify-center !rounded-full !border-2 !border-white !bg-[#4f46e5] !shadow-xs text-white hover:!scale-125 transition-all"
          data-testid={`node-branch-${id}-true`}
        >
          <Play size={8} weight="fill" className="text-white ml-0.5 pointer-events-none" />
        </Handle>
      </div>

      {/* Box 2: Condições verificadas + Badge azul */}
      <div className="rounded-lg border border-dashed border-border-strong bg-surface p-3 text-center flex flex-col items-center gap-2">
        {checks.length === 0 ? (
          <p className="text-xs text-text-subtle">{t("Sem condições configuradas")}</p>
        ) : (
          checks.slice(0, 3).map((check, idx) => (
            <span key={check.id ?? idx} className="text-xs font-medium text-text-muted">
              {fraseDaCondicao(check.field, check.op, check.value, nomes)}
            </span>
          ))
        )}
      </div>

      <div className="border-t border-border" />

      {/* Linha Inferior: Condições não foram cumpridas + Handle Falso (Vermelho) */}
      <div className="relative rounded-lg bg-surface-elevated px-3 py-2 flex items-center gap-2">
        <Info size={14} className="text-[#ef4444] shrink-0" />
        <span className="text-xs font-medium text-text-muted truncate">
          {t("Condições não foram cumpridas")}
        </span>
        <Handle
          type="source"
          id="false"
          position={Position.Right}
          className="!-right-[13.5px] !flex !h-5 !w-5 !items-center !justify-center !rounded-full !border-2 !border-white !bg-[#ef4444] !shadow-xs text-white hover:!scale-125 transition-all"
          data-testid={`node-branch-${id}-false`}
        >
          <Play size={8} weight="fill" className="text-white ml-0.5 pointer-events-none" />
        </Handle>
      </div>
    </div>
  ) : (
    <div className="flex w-full flex-col gap-1 rounded-lg border border-border bg-surface p-1.5">
      <div className="flex min-h-[40px] flex-col items-center gap-2 rounded-md border border-dashed border-[#ef4444]/40 bg-[#fff1f2] p-2.5 text-center">
        <div className="w-full text-center text-[11px] font-semibold leading-tight text-text-muted">
          {logicText}
        </div>
        <div className="flex w-full flex-col gap-1.5">
          {checks.length > 0 ? (
            checks.slice(0, 3).map((check, i) => (
              <div
                key={check.id ?? i}
                className="rounded-md border border-dashed border-border bg-surface px-2 py-1 text-[10px] leading-snug font-medium text-text-muted"
              >
                {fraseDaCondicao(check.field, check.op, check.value, nomes)}
              </div>
            ))
          ) : (
            <div className="rounded-md border border-dotted px-2 py-1 text-[10px] text-text-subtle">{t("Sem condições")}</div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <NodeCard
      id={id}
      visual={NODE_VISUALS.condition}
      label={data.label}
      subtitle={describeNodeConfig("condition", data.config, t)}
      selected={selected}
      errors={data.errors}
      simulating={data.simulating}
      customPreview={customPreview}
      showSource={isPerCheck}
      branches={isPerCheck ? nodeBranches({ type: "condition", config }) : []}
    />
  );
}
