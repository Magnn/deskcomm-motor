"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { showApiError } from "@/components/feedback/ApiErrorToast";

/** Reage a uma mensagem da conversa (`POST /api/v1/messages/:id/reagir`); o emoji aparece no balão. */
export function useReagir() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: { message_id: string; conversation_id: string; emoji: string }) =>
      apiClient.post<{ data: { id: string } }>(`/api/v1/messages/${args.message_id}/reagir`, { emoji: args.emoji }),
    onError: (err) => showApiError(err),
    onSuccess: (_d, args) => {
      qc.invalidateQueries({ queryKey: ["messages", args.conversation_id] });
    },
  });
}
