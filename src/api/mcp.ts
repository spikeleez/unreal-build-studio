import { invoke } from "@tauri-apps/api/core";
import type { McpAuditEntry, McpStatus } from "../types/mcp";

export const mcpApi = {
  getStatus: () => invoke<McpStatus>("get_mcp_status"),
  listAudit: (limit: number) => invoke<McpAuditEntry[]>("list_mcp_audit", { limit }),
  resolveApproval: (id: string, approved: boolean, remember: boolean) =>
    invoke<boolean>("resolve_mcp_approval", { id, approved, remember }),
};
