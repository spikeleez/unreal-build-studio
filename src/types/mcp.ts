export interface McpStatus {
  enabled: boolean;
  listening: boolean;
  activeSessions: number;
  pipeName: string;
  launchCommand: string;
  launchArgs: string[];
  auditLogPath: string;
  toolCount: number;
}

export interface McpAuditEntry {
  at: string;
  client: string;
  tool: string;
  arguments: Record<string, unknown>;
  ok: boolean;
  durationMs: number;
  error?: string | null;
}
