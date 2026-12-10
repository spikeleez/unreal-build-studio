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

export interface McpApprovalRequest {
  id: string;
  client: string;
  tool: string;
  title: string;
  summary: string;
  details: string[];
  destructive: boolean;
  expiresAt: string;
  offeredGrant: McpApprovalGrant | null;
}

export type McpApprovalGrant = { kind: "local_runs"; profileId: string; profileName: string };

export interface McpApprovalResolvedEvent {
  id: string;
  approved: boolean;
}

export type McpProfileChangeAction = "created" | "updated" | "deleted" | "restored";

export interface McpProfilesChangedEvent {
  profileId: string;
  action: McpProfileChangeAction;
  client: string;
}

export type McpClientConfigState = "missing" | "configured" | "outdated" | "unreadable";

export interface McpClientInfo {
  id: string;
  label: string;
  configPath: string;
  detected: boolean;
  state: McpClientConfigState;
  problem: string | null;
}
