import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";

/** Where each of these programs sits on PATH (Linux keeps a browser in `~/.local/bin` or `/snap/bin` as often as in `/usr/bin`). */
export const onPath = (...names: string[]): string[] =>
  names.flatMap((name) => (process.env.PATH ?? "").split(delimiter).map((dir) => join(dir, name)).filter((path) => existsSync(path)));
