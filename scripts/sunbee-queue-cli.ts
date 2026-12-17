// A command line for answering Sunbee's queued AI requests from a Claude Code session that has no `sunbee` MCP tools
// loaded (they are read when a session starts). Same endpoint, same checks as the MCP tools; prints no token.
//
//   npx tsx scripts/sunbee-queue-cli.ts status
//   npx tsx scripts/sunbee-queue-cli.ts wait [--max-minutes 360]   → costs no model tokens: returns (printing the counts) as soon as a request is waiting
//   npx tsx scripts/sunbee-queue-cli.ts next [--wait 50] [--model opus|sonnet] [--kinds speech_text,meme_picks]      → writes data/scratch/queue/task-<id>.md (+ img-<id>-N.jpg), prints the paths
//   npx tsx scripts/sunbee-queue-cli.ts submit <id> <file> [--model claude-opus-5-5]
//   npx tsx scripts/sunbee-queue-cli.ts fail <id> <reason>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import "../server/load-env.js";
import { getDb } from "../server/services/db/client.js";
import { getSettings } from "../server/settings-store.js";

const outDir = process.env.SUNBEE_QUEUE_DIR ?? "data/scratch/queue";
const url = process.env.SUNBEE_MCP_URL ?? "http://127.0.0.1:4317/mcp";
const user = getDb().prepare("SELECT id FROM users ORDER BY (role = 'admin') DESC, created_at LIMIT 1").get() as { id: string } | undefined;
const token = user ? getSettings(user.id).mcpToken : undefined;
if (!token) throw new Error("MCP chưa bật: chạy scripts/connect-mcp-clients.ts.");

type Content = { type: string; text?: string; data?: string; mimeType?: string };
async function call(tool: string, args: Record<string, unknown>) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }),
  });
  const body = await res.text();
  const data = /^data: (.*)$/m.exec(body)?.[1] ?? body;
  const parsed = JSON.parse(data) as { result?: { content: Content[]; isError?: boolean }; error?: { message?: string } };
  if (parsed.error || !parsed.result) throw new Error(parsed.error?.message ?? body.slice(0, 200));
  return parsed.result;
}

const [command, a, b, ...rest] = process.argv.slice(2);
const flag = (name: string) => {
  const at = process.argv.indexOf(name);
  return at >= 0 ? process.argv[at + 1] : undefined;
};

if (command === "wait") {
  // A plain loop, not a model: run it in the background and the session is woken only when there is work.
  const until = Date.now() + Number(flag("--max-minutes") ?? 360) * 60_000;
  for (;;) {
    const text = (await call("sunbee_ai_queue_status", {})).content[0]?.text ?? "{}";
    if ((JSON.parse(text) as { pending: number }).pending > 0) {
      console.log(text);
      break;
    }
    if (Date.now() > until) {
      console.log("Hết thời gian chờ, không có việc.");
      break;
    }
    await new Promise((done) => setTimeout(done, 3000));
  }
} else if (command === "status") {
  console.log((await call("sunbee_ai_queue_status", {})).content[0]?.text);
} else if (command === "next") {
  const kinds = flag("--kinds")?.split(",").map((k) => k.trim()).filter(Boolean);
  const result = await call("sunbee_ai_next_task", {
    wait_seconds: Number(flag("--wait") ?? 50),
    model: flag("--model") ?? "any",
    ...(kinds?.length ? { kinds } : {}),
  });
  const id = /#([0-9a-f-]{36})/.exec(result.content[0]?.text ?? "")?.[1];
  if (!id) {
    console.log(result.content[0]?.text ?? "Hàng đợi trống.");
  } else {
    mkdirSync(outDir, { recursive: true });
    let images = 0;
    const parts = result.content.map((part) => {
      if (part.type === "image" && part.data) {
        const ext = (part.mimeType ?? "image/jpeg").split("/")[1] ?? "jpg";
        const file = join(outDir, `img-${id}-${++images}.${ext}`);
        writeFileSync(file, Buffer.from(part.data, "base64"));
        return `[ẢNH ${images}: ${file}]`;
      }
      return part.text ?? "";
    });
    const file = join(outDir, `task-${id}.md`);
    writeFileSync(file, parts.join("\n"), "utf8");
    console.log(`Việc ${id}: đọc ${file}${images ? ` và xem ${images} ảnh (đường dẫn ghi trong file)` : ""}. Làm xong: submit ${id} <file kết quả>.`);
  }
} else if (command === "submit" && a && b) {
  const result = await call("sunbee_ai_submit", { id: a, result: readFileSync(b, "utf8"), ...(flag("--model") ? { model: flag("--model") } : {}) });
  // A refusal can carry pictures (a scene program run and photographed by the app): saved to files to be looked at.
  mkdirSync(outDir, { recursive: true });
  let shown = 0;
  const parts = result.content.map((part) => {
    if (part.type !== "image" || !part.data) return part.text ?? "";
    const file = join(outDir, `preview-${a}-${++shown}.${(part.mimeType ?? "image/jpeg").split("/")[1] ?? "jpg"}`);
    writeFileSync(file, Buffer.from(part.data, "base64"));
    return `[ẢNH ${shown}: ${file}  (xem bằng Read)]`;
  });
  console.log(`${result.isError ? "LỖI: " : ""}${parts.join("\n")}`);
} else if (command === "fail" && a) {
  console.log((await call("sunbee_ai_fail", { id: a, reason: [b, ...rest].join(" ") || "không làm được" })).content[0]?.text);
} else {
  console.log("Dùng: wait | status | next [--wait 50] [--model opus|sonnet] | submit <id> <file> [--model m] | fail <id> <lý do>");
}
process.exit(0);
