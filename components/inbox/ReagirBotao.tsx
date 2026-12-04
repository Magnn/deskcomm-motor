"use client";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT } from "@/hooks/i18n/useT";
import { useReagir } from "@/hooks/inbox/useReagir";
import { Smiley } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

/** Os seis do WhatsApp. */
const EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;

/** Reagir a um balão da cliente, como no WhatsApp: abre os emojis, o escolhido vai para o canto do balão. */
export function ReagirBotao({ messageId, conversationId }: { messageId: string; conversationId: string }) {
  const t = useT();
  const [aberto, setAberto] = useState(false);
  const reagir = useReagir();
  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("Reagir a esta mensagem")}
          className={cn(
            "rounded-md p-1 text-muted-foreground transition-opacity hover:bg-muted",
            // A mesma regra do Responder: visível no toque, só no hover onde existe hover.
            "opacity-100 [@media(hover:hover)]:opacity-0",
            "[@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100",
            aberto && "opacity-100",
          )}
        >
          <Smiley size={14} />
        </button>
      </PopoverTrigger>
      <PopoverContent className="flex w-auto gap-1 p-1" side="top">
        {EMOJIS.map((e) => (
          <button
            key={e}
            type="button"
            disabled={reagir.isPending}
            onClick={() => {
              reagir.mutate({ message_id: messageId, conversation_id: conversationId, emoji: e });
              setAberto(false);
            }}
            className="rounded-md px-1.5 py-1 text-lg leading-none hover:bg-muted disabled:opacity-50"
          >
            {e}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
