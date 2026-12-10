export const MCP_SERVER_NAME = "unreal-build-studio";

export interface McpLaunchSpec {
  command: string;
  args: string[];
}

export interface McpClientTarget {
  id: string;
  label: string;
  locationPt: string;
  locationEn: string;
  render: (launch: McpLaunchSpec) => string;
}

const quoteShellArg = (value: string): string => (/[\s"]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value);

const tomlString = (value: string): string => (value.includes("'") ? JSON.stringify(value) : `'${value}'`);

const mcpServersJson = (launch: McpLaunchSpec): string =>
  JSON.stringify(
    { mcpServers: { [MCP_SERVER_NAME]: { command: launch.command, args: launch.args } } },
    null,
    2
  );

export const MCP_CLIENT_TARGETS: readonly McpClientTarget[] = [
  {
    id: "claude-code",
    label: "Claude Code",
    locationPt: "Rode no terminal (escopo do usuário)",
    locationEn: "Run in a terminal (user scope)",
    render: (launch) =>
      `claude mcp add --scope user ${MCP_SERVER_NAME} -- ${[launch.command, ...launch.args]
        .map(quoteShellArg)
        .join(" ")}`,
  },
  {
    id: "claude-desktop",
    label: "Claude Desktop",
    locationPt: "%APPDATA%\\Claude\\claude_desktop_config.json",
    locationEn: "%APPDATA%\\Claude\\claude_desktop_config.json",
    render: mcpServersJson,
  },
  {
    id: "cursor",
    label: "Cursor",
    locationPt: "%USERPROFILE%\\.cursor\\mcp.json",
    locationEn: "%USERPROFILE%\\.cursor\\mcp.json",
    render: mcpServersJson,
  },
  {
    id: "codex",
    label: "Codex",
    locationPt: "%USERPROFILE%\\.codex\\config.toml",
    locationEn: "%USERPROFILE%\\.codex\\config.toml",
    render: (launch) =>
      [
        `[mcp_servers.${MCP_SERVER_NAME}]`,
        `command = ${tomlString(launch.command)}`,
        `args = [${launch.args.map(tomlString).join(", ")}]`,
      ].join("\n"),
  },
  {
    id: "gemini",
    label: "Gemini CLI",
    locationPt: "%USERPROFILE%\\.gemini\\settings.json",
    locationEn: "%USERPROFILE%\\.gemini\\settings.json",
    render: mcpServersJson,
  },
  {
    id: "vscode",
    label: "VS Code",
    locationPt: ".vscode\\mcp.json do workspace",
    locationEn: "Workspace .vscode\\mcp.json",
    render: (launch) =>
      JSON.stringify(
        { servers: { [MCP_SERVER_NAME]: { type: "stdio", command: launch.command, args: launch.args } } },
        null,
        2
      ),
  },
];
