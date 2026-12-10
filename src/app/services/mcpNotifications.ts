import type { McpProfilesChangedEvent } from "../../types/mcp";
import type { Translate } from "../types";

export function describeMcpProfileChange(
  event: McpProfilesChangedEvent,
  profileName: string,
  t: Translate
): string {
  const by = event.client;
  switch (event.action) {
    case "created":
      return t(`Perfil "${profileName}" criado por ${by} via MCP.`, `Profile "${profileName}" created by ${by} through MCP.`);
    case "deleted":
      return t(`Perfil apagado por ${by} via MCP.`, `Profile deleted by ${by} through MCP.`);
    case "restored":
      return t(
        `Alteração desfeita no perfil "${profileName}" por ${by} via MCP.`,
        `Change reverted on profile "${profileName}" by ${by} through MCP.`
      );
    case "updated":
      return t(`Perfil "${profileName}" alterado por ${by} via MCP.`, `Profile "${profileName}" changed by ${by} through MCP.`);
  }
}
