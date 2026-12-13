// The scopes an MCP client can be granted. Shared by the authorization server
// (/auth.ts), the consent page and the /mcp route.
export const MCP_SCOPES = ["life:read", "life:propose"] as const;

export type McpScope = (typeof MCP_SCOPES)[number];

/** What each scope lets an agent do, as the consent page says it. */
export const SCOPE_LABELS: Record<string, string> = {
  "life:read": "持ち物・服・コーデ・予定・定期タスクを読む",
  "life:propose": "提案を受け箱に送る（反映するかはあなたが決めます）",
  offline_access: "あなたが使っていない間も接続を保つ",
};
