import { useCallback, useState } from "react";
import { mcpApi } from "../../api/mcp";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import type { McpApprovalRequest, McpApprovalResolvedEvent } from "../../types/mcp";

export interface McpApprovalsState {
  current: McpApprovalRequest | null;
  pendingCount: number;
  respond: (approved: boolean, remember: boolean) => Promise<void>;
}

export function useMcpApprovals(): McpApprovalsState {
  const [queue, setQueue] = useState<McpApprovalRequest[]>([]);

  const drop = useCallback((id: string) => {
    setQueue((prev) => prev.filter((r) => r.id !== id));
  }, []);

  useTauriEvent<McpApprovalRequest>("mcp-approval-requested", (request) => {
    setQueue((prev) => (prev.some((r) => r.id === request.id) ? prev : [...prev, request]));
  });
  useTauriEvent<McpApprovalResolvedEvent>("mcp-approval-resolved", (event) => drop(event.id));

  const current = queue[0] ?? null;

  const respond = useCallback(
    async (approved: boolean, remember: boolean) => {
      if (!current) return;
      drop(current.id);
      await mcpApi.resolveApproval(current.id, approved, remember).catch(() => false);
    },
    [current, drop]
  );

  return { current, pendingCount: queue.length, respond };
}
