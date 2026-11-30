#!/usr/bin/env node
// A stdio bridge for Claude Desktop: Desktop starts it as an MCP server over stdin/stdout, it passes every message on to
// Sunbee's HTTP MCP endpoint (with the token) and writes the answers back. No packages needed (Node 18+).
//
// claude_desktop_config.json (Settings → Developer → Edit Config):
//   {
//     "mcpServers": {
//       "sunbee": {
//         "command": "node",
//         "args": ["D:\\Projects\\Sunbee-Studio\\scripts\\sunbee-mcp-stdio.mjs"],
//         "env": {
//           "SUNBEE_MCP_URL": "http://127.0.0.1:4317/mcp",
//           "SUNBEE_MCP_TOKEN": "<token from Sunbee → Settings → MCP>"
//         }
//       }
//     }
//   }
// Then restart Claude Desktop. (Prod serves on :4400 — set SUNBEE_MCP_URL to that.)
import { createInterface } from "node:readline";

const url = process.env.SUNBEE_MCP_URL || "http://127.0.0.1:4317/mcp";
const token = process.env.SUNBEE_MCP_TOKEN || "";
if (!token) {
  console.error("[sunbee-mcp] SUNBEE_MCP_TOKEN is not set (Sunbee → Settings → MCP).");
  process.exit(1);
}

let sessionId = null;

const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const fail = (id, text) => {
  if (id !== undefined && id !== null) send({ jsonrpc: "2.0", id, error: { code: -32000, message: text } });
  else console.error(`[sunbee-mcp] ${text}`);
};

/** Every JSON message found in a response body: plain JSON or an event stream (`data:` lines). */
function messagesOf(contentType, body) {
  const text = body.trim();
  if (!text) return [];
  if (contentType.includes("text/event-stream")) {
    return text
      .split(/\r?\n\r?\n/)
      .map((event) =>
        event
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n"),
      )
      .filter(Boolean)
      .map((data) => JSON.parse(data));
  }
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : [parsed];
}

async function forward(line) {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    console.error("[sunbee-mcp] ignoring a line that is not JSON");
    return;
  }
  const id = message.id;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${token}`,
        ...(sessionId ? { "mcp-session-id": sessionId } : {}),
      },
      body: line,
    });
    sessionId = response.headers.get("mcp-session-id") || sessionId;
    const body = await response.text();
    if (!response.ok && response.status !== 202) {
      fail(id, `Sunbee trả lỗi ${response.status}: ${body.slice(0, 300)}`);
      return;
    }
    for (const reply of messagesOf(response.headers.get("content-type") || "", body)) send(reply);
  } catch (err) {
    fail(id, `Không nối được Sunbee tại ${url}: ${err instanceof Error ? err.message : String(err)}. Sunbee đang chạy chưa?`);
  }
}

// Requests are passed on at once, not one after another: a task request can wait many seconds for work to appear.
const lines = createInterface({ input: process.stdin });
const pending = new Set();
lines.on("line", (line) => {
  if (!line.trim()) return;
  const job = forward(line).finally(() => pending.delete(job));
  pending.add(job);
});
lines.on("close", () => {
  void Promise.allSettled([...pending]).then(() => process.exit(0));
});
