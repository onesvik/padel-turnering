import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import type { Connect, Plugin } from "vite";

/**
 * Backups on the Mac running the app: the browser posts a copy of a tournament at each
 * milestone (new round, playoffs, finished) and of the player library when it changes, and
 * they're written as JSON files. PADEL_BACKUP_DIR moves the folder, e.g. into iCloud Drive.
 */
const dir = resolve((process.env.PADEL_BACKUP_DIR ?? "backups").replace(/^~(?=\/|$)/, homedir()));
const keepPerTournament = 50;
const keepLibrary = 20;
const safeName = /^[\w.-]+\.json$/;

export interface BackupEntry {
  file: string;
  kind: "tournament" | "library";
  tournamentId?: string;
  name: string;
  label: string;
  at: string;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "x";

const stamp = () => new Date().toISOString().replace(/[:.]/g, "-").replace(/Z$/, "");

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

async function list(): Promise<BackupEntry[]> {
  await mkdir(dir, { recursive: true });
  const files = (await readdir(dir)).filter((f) => safeName.test(f)).sort().reverse();
  const entries: BackupEntry[] = [];
  for (const file of files) {
    try {
      const data = JSON.parse(await readFile(join(dir, file), "utf8")) as { meta?: Omit<BackupEntry, "file"> };
      if (data.meta) entries.push({ file, ...data.meta });
    } catch {
      // Not one of ours, or half written; skip it.
    }
  }
  return entries.sort((x, y) => y.at.localeCompare(x.at));
}

/** Keeps the newest `keep` files matching `prefix`. */
async function prune(prefix: string, keep: number) {
  const files = (await readdir(dir)).filter((f) => f.startsWith(prefix)).sort().reverse();
  await Promise.all(files.slice(keep).map((f) => unlink(join(dir, f))));
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  await mkdir(dir, { recursive: true });

  if (req.method === "GET" && url.pathname === "/api/backups") {
    return send(res, 200, { dir, entries: await list() });
  }

  if (req.method === "GET" && url.pathname === "/api/backups/file") {
    const file = url.searchParams.get("name") ?? "";
    if (!safeName.test(file)) return send(res, 400, { error: "Bad file name" });
    return send(res, 200, JSON.parse(await readFile(join(dir, file), "utf8")));
  }

  if (req.method === "POST" && url.pathname === "/api/backups/tournament") {
    const body = (await readBody(req)) as { tournament?: { id: string; name: string }; label?: string };
    const t = body.tournament;
    if (!t?.id) return send(res, 400, { error: "No tournament" });
    const label = slug(body.label ?? "backup");
    const prefix = `tournament_${slug(t.id)}_`;
    const file = `${prefix}${stamp()}_${slug(t.name)}_${label}.json`;
    const meta: Omit<BackupEntry, "file"> = { kind: "tournament", tournamentId: t.id, name: t.name, label: body.label ?? "backup", at: new Date().toISOString() };
    await writeFile(join(dir, file), JSON.stringify({ meta, tournament: t }));
    await prune(prefix, keepPerTournament);
    return send(res, 200, { file });
  }

  if (req.method === "POST" && url.pathname === "/api/backups/library") {
    const body = (await readBody(req)) as { players?: unknown[]; groups?: unknown[]; templates?: unknown[] };
    const prefix = "library_";
    const file = `${prefix}${stamp()}.json`;
    const meta: Omit<BackupEntry, "file"> = {
      kind: "library",
      name: "Players, groups and templates",
      label: `${body.players?.length ?? 0} players`,
      at: new Date().toISOString(),
    };
    await writeFile(join(dir, file), JSON.stringify({ meta, ...body }));
    await prune(prefix, keepLibrary);
    return send(res, 200, { file });
  }

  return send(res, 404, { error: "Not found" });
}

const middleware: Connect.NextHandleFunction = (req, res, next) => {
  if (!req.url?.startsWith("/api/backups")) return next();
  handle(req, res).catch((e: unknown) => send(res, 500, { error: e instanceof Error ? e.message : "Backup failed" }));
};

export function backupsPlugin(): Plugin {
  return {
    name: "padel-backups",
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  };
}
