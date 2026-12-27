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
      return t(`Projeto "${profileName}" criado por ${by} via MCP.`, `Project "${profileName}" created by ${by} through MCP.`);
    case "deleted":
      return t(`Projeto apagado por ${by} via MCP.`, `Project deleted by ${by} through MCP.`);
    case "restored":
      return t(
        `Alteração desfeita no projeto "${profileName}" por ${by} via MCP.`,
        `Change reverted on project "${profileName}" by ${by} through MCP.`
      );
    case "updated":
      return t(`Projeto "${profileName}" alterado por ${by} via MCP.`, `Project "${profileName}" changed by ${by} through MCP.`);
  }
}
