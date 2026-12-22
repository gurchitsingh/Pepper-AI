import { apiFetch } from "./client";

export interface McpToken {
  url: string;
}

export interface ConnectorStatus {
  connected: boolean;
  last_used: string | null;
}

/** Issues a new MCP link. Treat it as a secret: it grants access to the user's saves. */
export function createMcpToken() {
  return apiFetch<McpToken>("/connectors/mcp-token", { method: "POST" });
}

export function getConnectorStatus() {
  return apiFetch<ConnectorStatus>("/connectors/status");
}

export function revokeMcpToken() {
  return apiFetch<void>("/connectors/mcp-token", { method: "DELETE" });
}
