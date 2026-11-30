// Connects Claude Code (VSCode) and Claude Desktop to this Sunbee's MCP server, once: turns MCP on for the account when it
// is off (keeps an existing token), writes the stdio bridge into Claude Desktop's config and registers the HTTP server with
// Claude Code for this project. Prints no token. Safe to run again: it replaces the "sunbee" entries.
//
//   npx tsx scripts/connect-mcp-clients.ts [--only code|desktop] [--user <userId>] [--url http://127.0.0.1:4317/mcp]
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import "../server/load-env.js";
import { getDb } from "../server/services/db/client.js";
import { generateMcpToken } from "../server/services/mcp/token.js";
import { getSettings, setSettings } from "../server/settings-store.js";

const arg = (name: string) => {
  const at = process.argv.indexOf(name);
  return at >= 0 ? process.argv[at + 1] : undefined;
};

const only = arg("--only");
const url = arg("--url") ?? process.env.SUNBEE_MCP_URL ?? "http://127.0.0.1:4317/mcp";
const user =
  (arg("--user")
    ? (getDb().prepare("SELECT id, role FROM users WHERE id = ?").get(arg("--user")) as { id: string; role: string } | undefined)
    : (getDb().prepare("SELECT id, role FROM users ORDER BY (role = 'admin') DESC, created_at LIMIT 1").get() as
        | { id: string; role: string }
        | undefined)) ?? null;
if (!user) throw new Error("Không tìm thấy tài khoản Sunbee.");

// 1. The token: kept when MCP is already on.
let settings = getSettings(user.id);
if (!settings.mcpEnabled || !settings.mcpToken) {
  settings = setSettings(user.id, { mcpEnabled: true, mcpToken: generateMcpToken() });
  console.log("MCP: đã bật cho tài khoản (token mới).");
} else {
  console.log("MCP: đã bật sẵn, dùng lại token hiện có.");
}
const token = settings.mcpToken!;

// 2. Claude Desktop: the stdio bridge, in every config file it may read (store build and plain install).
const bridge = resolve("scripts/sunbee-mcp-stdio.mjs");
const local = process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local");
const roaming = process.env.APPDATA ?? join(homedir(), "AppData", "Roaming");
const desktopDirs = [
  ...(existsSync(join(local, "Packages"))
    ? readdirSync(join(local, "Packages"))
        .filter((name) => name.startsWith("Claude_"))
        .map((name) => join(local, "Packages", name, "LocalCache", "Roaming", "Claude"))
    : []),
  join(roaming, "Claude"),
].filter((dir) => existsSync(dir));
if (only === "code") console.log("Claude Desktop: bỏ qua (--only code).");
else if (desktopDirs.length === 0) console.log("Claude Desktop: không thấy thư mục cấu hình — bỏ qua.");
for (const dir of only === "code" ? [] : desktopDirs) {
  const file = join(dir, "claude_desktop_config.json");
  let config: { mcpServers?: Record<string, unknown> } = {};
  if (existsSync(file)) {
    config = JSON.parse(readFileSync(file, "utf8")) as typeof config;
    copyFileSync(file, `${file}.bak`);
  } else mkdirSync(dirname(file), { recursive: true });
  config.mcpServers = {
    ...config.mcpServers,
    sunbee: { command: process.execPath, args: [bridge], env: { SUNBEE_MCP_URL: url, SUNBEE_MCP_TOKEN: token } },
  };
  writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  console.log(`Claude Desktop: đã ghi ${file} (bản cũ: .bak). Khởi động lại Claude Desktop để nhận.`);
}

// 3. Claude Code: the HTTP server, for this project only (kept in Claude Code's own settings, not in the repo).
const extensions = join(homedir(), ".vscode", "extensions");
const bundled = existsSync(extensions)
  ? readdirSync(extensions)
      .filter((name) => name.startsWith("anthropic.claude-code-"))
      .sort()
      .reverse()
      .map((name) => join(extensions, name, "resources", "native-binary", "claude.exe"))
      .find((file) => existsSync(file))
  : undefined;
const claude = process.env.CLAUDE_BIN ?? bundled ?? "claude";
const run = (args: string[]) => spawnSync(claude, args, { cwd: process.cwd(), encoding: "utf8" });
if (only === "desktop") {
  console.log("Claude Code: bỏ qua (--only desktop).");
  process.exit(0);
}
run(["mcp", "remove", "sunbee", "--scope", "local"]);
const added = run(["mcp", "add", "--transport", "http", "--scope", "local", "sunbee", url, "--header", `Authorization: Bearer ${token}`]);
if (added.status === 0) console.log("Claude Code: đã đăng ký MCP server `sunbee` cho dự án này. Mở phiên mới (hoặc /mcp) để dùng.");
else console.log(`Claude Code: không đăng ký được (${(added.stderr || added.stdout || String(added.error)).trim().replace(token, "***").slice(0, 200)}).`);
process.exit(0);
