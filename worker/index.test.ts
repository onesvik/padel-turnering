import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import worker from "./index";

/** D1 over node:sqlite: same SQL dialect, enough of the API for the Worker. */
function fakeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const statement = (sql: string, values: SQLInputValue[] = []) => ({
    sql,
    values,
    bind: (...v: SQLInputValue[]) => statement(sql, v),
    all: async <T>() => ({ results: db.prepare(sql).all(...values) as T[] }),
  });
  return {
    db,
    prepare: (sql: string) => statement(sql),
    batch: async (statements: ReturnType<typeof statement>[]) => {
      db.exec("BEGIN");
      for (const s of statements) db.prepare(s.sql).run(...s.values);
      db.exec("COMMIT");
    },
  };
}

type Reply = {
  admin: boolean;
  changes: { kind: string; id: string; data: string | null }[];
  refused: { kind: string; id: string; reason: string }[];
};

let d1: ReturnType<typeof fakeD1>;
const env = () => ({ DB: d1, ASSETS: { fetch: async () => new Response() }, CLUB_CODE_TEST: "member", CLUB_ADMIN_TEST: "boss" });

async function push(code: string, changes: { kind: string; id: string; data: unknown }[], since = Number.MAX_SAFE_INTEGER) {
  const res = await worker.fetch(
    new Request("https://padelo.test/api/sync", {
      method: "POST",
      headers: { "X-Club-Code": code },
      body: JSON.stringify({ since, changes: changes.map((c) => ({ ...c, data: c.data === null ? null : JSON.stringify(c.data) })) }),
    }),
    env(),
  );
  return { status: res.status, ...((await res.json()) as Reply) };
}

const stored = (kind: string, id: string) =>
  d1.db.prepare("SELECT data, deleted FROM club_records WHERE kind = ? AND id = ?").get(kind, id) as { data: string | null; deleted: number };

beforeEach(() => {
  d1 = fakeD1();
});

describe("club sync permissions", () => {
  it("tells a device whether its code is the admin code", async () => {
    expect((await push("member", [])).admin).toBe(false);
    expect((await push("boss", [])).admin).toBe(true);
    expect((await push("nope", [])).status).toBe(401);
  });

  it("lets members play and finish a tournament, then locks it", async () => {
    await push("member", [{ kind: "tournaments", id: "t1", data: { name: "Monday", status: "active" } }]);
    const finish = await push("member", [{ kind: "tournaments", id: "t1", data: { name: "Monday", status: "finished" } }]);
    expect(finish.refused).toEqual([]);

    const reopen = await push("member", [{ kind: "tournaments", id: "t1", data: { name: "Monday", status: "active" } }]);
    expect(reopen.refused).toEqual([{ kind: "tournaments", id: "t1", reason: "finished" }]);
    // The server's version comes back so the device can put it back.
    expect(reopen.changes).toContainEqual({ kind: "tournaments", id: "t1", data: JSON.stringify({ name: "Monday", status: "finished" }) });
    expect(JSON.parse(stored("tournaments", "t1").data!).status).toBe("finished");

    expect((await push("member", [{ kind: "tournaments", id: "t1", data: null }])).refused).toHaveLength(1);
    expect(stored("tournaments", "t1").deleted).toBe(0);
  });

  it("lets an admin reopen and delete a finished tournament, keeping its data", async () => {
    await push("member", [{ kind: "tournaments", id: "t1", data: { name: "Monday", status: "finished" } }]);
    expect((await push("boss", [{ kind: "tournaments", id: "t1", data: { name: "Monday", status: "active" } }])).refused).toEqual([]);
    await push("boss", [{ kind: "tournaments", id: "t1", data: null }]);
    expect(stored("tournaments", "t1")).toEqual({ data: JSON.stringify({ name: "Monday", status: "active" }), deleted: 1 });
  });

  it("keeps player deletes and club settings for admins, and applies the rest of a member's batch", async () => {
    await push("boss", [
      { kind: "players", id: "p1", data: { name: "Kari" } },
      { kind: "club", id: "departments", data: { departments: ["Sales"] } },
    ]);
    const reply = await push("member", [
      { kind: "players", id: "p1", data: null },
      { kind: "club", id: "departments", data: { departments: [] } },
      { kind: "players", id: "p2", data: { name: "Ola" } },
    ]);
    expect(reply.refused.map((r) => r.reason)).toEqual(["delete-player", "club"]);
    expect(stored("players", "p1").deleted).toBe(0);
    expect(stored("players", "p2").data).toBe(JSON.stringify({ name: "Ola" }));
    expect(JSON.parse(stored("club", "departments").data!).departments).toEqual(["Sales"]);
  });

  it("answers a refused new club setting with a delete", async () => {
    const reply = await push("member", [{ kind: "club", id: "departments", data: { departments: ["IT"] } }]);
    expect(reply.changes).toEqual([{ kind: "club", id: "departments", data: null }]);
  });
});
