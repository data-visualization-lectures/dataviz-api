// プロジェクトとアカウントの削除で、公開共有（行と公開ファイル）も消えることを確かめる。

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.SUPABASE_URL = "http://127.0.0.1:54321";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_dummy";
delete process.env.USE_ENV_FILE;

const { supabaseAdmin } = await import("./supabase.ts");
const { logger } = await import("./logger.ts");
const { SHARE_STORES } = await import("./project-shares.ts");
const { default: projectHandler } = await import("../projects/[id].ts");
const { default: accountHandler } = await import("../delete-account.ts");

logger.info = () => {};
logger.warn = () => {};
logger.error = () => {};

type Row = Record<string, any>;

const ME = "user-1";
const OTHER = "user-2";
const MINE = "11111111-1111-4111-8111-111111111111";
const MINE_2 = "22222222-2222-4222-8222-222222222222";
const THEIRS = "33333333-3333-4333-8333-333333333333";

let tables: Record<string, Row[]>;
let files: Record<string, Set<string>>;
/** "delete:kepler_gl_shares" や "remove:kepler-gl-shares" を入れると、その操作が失敗する。 */
let failing: Set<string>;
let deletedUsers: string[];

function from(table: string) {
  const filters: Array<(row: Row) => boolean> = [];
  let op = "select";
  const run = () => {
    if (failing.has(`${op}:${table}`)) {
      return { data: null, error: { message: `${op} ${table} failed` } };
    }
    const rows = tables[table] ?? [];
    const matched = rows.filter((row) => filters.every((filter) => filter(row)));
    if (op === "delete") tables[table] = rows.filter((row) => !matched.includes(row));
    return { data: matched, error: null };
  };
  const first = async () => {
    const { data, error } = run();
    return { data: data?.[0] ?? null, error };
  };
  const builder: any = {
    select: () => builder,
    delete: () => ((op = "delete"), builder),
    eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), builder),
    in: (column: string, values: unknown[]) => (
      filters.push((row) => values.includes(row[column])), builder
    ),
    single: first,
    maybeSingle: first,
    then: (resolve: any, reject: any) => Promise.resolve().then(run).then(resolve, reject),
  };
  return builder;
}

(supabaseAdmin as any).from = from;
Object.defineProperty(supabaseAdmin, "storage", {
  value: {
    from: (bucket: string) => ({
      remove: async (paths: string[]) => {
        if (failing.has(`remove:${bucket}`)) return { error: new Error("remove failed") };
        for (const path of paths) files[bucket]?.delete(path);
        return { error: null };
      },
    }),
  },
});
(supabaseAdmin.auth as any).getUser = async () => ({
  data: { user: { id: ME, email: "person@example.com" } },
  error: null,
});
(supabaseAdmin.auth as any).admin = {
  deleteUser: async (id: string) => (deletedUsers.push(id), { data: {}, error: null }),
};

test.beforeEach(() => {
  const project = (id: string, userId: string) => ({
    id,
    user_id: userId,
    app_name: "kepler-gl",
    storage_path: `${userId}/${id}.json`,
    thumbnail_path: null,
  });
  const share = (id: string, projectId: string) => ({
    id,
    source_project_id: projectId,
    snapshot_storage_path: `${id}/project.json`,
  });
  tables = {
    projects: [project(MINE, ME), project(MINE_2, ME), project(THEIRS, OTHER)],
    kepler_gl_shares: [share("s-1", MINE), share("s-2", MINE_2), share("s-3", THEIRS)],
    subscriptions: [
      {
        user_id: ME,
        plan_id: "viz_monthly_jpy",
        status: "active",
        current_period_end: new Date(Date.now() + 864e5).toISOString(),
      },
    ],
    plans: [{ id: "viz_monthly_jpy", scope: "viz" }],
  };
  files = {
    user_projects: new Set(tables.projects.map((row) => row.storage_path)),
    "kepler-gl-shares": new Set(tables.kepler_gl_shares.map((row) => row.snapshot_storage_path)),
  };
  failing = new Set();
  deletedUsers = [];
});

async function call(handler: any, method: string, query: Row = {}) {
  const res: any = {
    setHeader: () => res,
    status: (code: number) => ((res.statusCode = code), res),
    json: (body: unknown) => ((res.body = body), res),
    end: () => res,
  };
  await handler({ method, query, headers: { authorization: "Bearer token" } }, res);
  return res;
}

const shareIds = () => tables.kepler_gl_shares.map((row) => row.id);
const projectIds = () => tables.projects.map((row) => row.id);

test("プロジェクトを削除すると、その共有だけが行とファイルの両方から消える", async () => {
  const res = await call(projectHandler, "DELETE", { id: MINE });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(projectIds(), [MINE_2, THEIRS]);
  assert.deepEqual(shareIds(), ["s-2", "s-3"]);
  assert.deepEqual([...files["kepler-gl-shares"]], ["s-2/project.json", "s-3/project.json"]);
});

test("共有の無いプロジェクトも、これまでどおり削除できる", async () => {
  tables.kepler_gl_shares = [];
  const res = await call(projectHandler, "DELETE", { id: MINE });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(projectIds(), [MINE_2, THEIRS]);
});

test("他人のプロジェクトを指定しても、共有は消えない", async () => {
  const res = await call(projectHandler, "DELETE", { id: THEIRS });

  assert.equal(res.statusCode, 404);
  assert.deepEqual(shareIds(), ["s-1", "s-2", "s-3"]);
  assert.equal(files["kepler-gl-shares"].size, 3);
});

for (const step of [
  "select:kepler_gl_shares",
  "remove:kepler-gl-shares",
  "delete:kepler_gl_shares",
]) {
  test(`共有の削除に失敗したら（${step}）プロジェクトを残し、やり直せる`, async () => {
    failing.add(step);
    const failed = await call(projectHandler, "DELETE", { id: MINE });

    assert.equal(failed.statusCode, 500);
    assert.deepEqual(failed.body, { error: "share_delete_failed" });
    assert.ok(projectIds().includes(MINE));
    assert.ok(files.user_projects.has(`${ME}/${MINE}.json`));
    assert.ok(shareIds().includes("s-1"));

    failing.clear();
    const retried = await call(projectHandler, "DELETE", { id: MINE });
    assert.equal(retried.statusCode, 200);
    assert.ok(!shareIds().includes("s-1"));
  });
}

test("アカウントを削除すると、本人の共有がすべて消え、他人の共有は残る", async () => {
  const res = await call(accountHandler, "POST");

  assert.equal(res.statusCode, 200);
  assert.deepEqual(shareIds(), ["s-3"]);
  assert.deepEqual([...files["kepler-gl-shares"]], ["s-3/project.json"]);
  assert.deepEqual(deletedUsers, [ME]);
});

test("アカウントの削除で共有を消せなければ、何も消さずに止める", async () => {
  failing.add("remove:kepler-gl-shares");
  const res = await call(accountHandler, "POST");

  assert.equal(res.statusCode, 500);
  assert.deepEqual(projectIds(), [MINE, MINE_2, THEIRS]);
  assert.equal(files.user_projects.size, 3);
  assert.deepEqual(deletedUsers, []);
});

for (const store of SHARE_STORES) {
  test(`プロジェクトを削除すると ${store.table} の共有も消える`, async () => {
    const rows = [
      { id: "mine", source_project_id: MINE },
      { id: "theirs", source_project_id: THEIRS },
    ];
    tables[store.table] = rows;
    if (store.bucket) files[store.bucket] = new Set(rows.flatMap(store.filePaths!));
    const theirFiles = store.filePaths?.(rows[1]) ?? [];

    const res = await call(projectHandler, "DELETE", { id: MINE });

    assert.equal(res.statusCode, 200);
    assert.deepEqual(tables[store.table].map((row) => row.id), ["theirs"]);
    if (store.bucket) assert.deepEqual([...files[store.bucket]], theirFiles);
  });
}

test("1つのツールの共有で失敗しても、プロジェクトは残る", async () => {
  failing.add("select:race_chart_builder_shares");
  const res = await call(projectHandler, "DELETE", { id: MINE });

  assert.equal(res.statusCode, 500);
  assert.ok(projectIds().includes(MINE));
});

// 共有テーブルを足して gen:types したときに、削除の対象へ足し忘れたら失敗する。
test("source_project_id を持つ共有テーブルは、すべて削除の対象に入っている", () => {
  const types = readFileSync(new URL("./database.types.ts", import.meta.url), "utf8");
  const found = [...types.matchAll(/\n      (\w+_shares): \{\n        Row: \{([^}]*)\}/g)]
    .filter(([, , columns]) => columns.includes("source_project_id"))
    .map(([, table]) => table);

  assert.ok(found.length >= 9);
  const covered = SHARE_STORES.map((store) => store.table);
  assert.deepEqual(found.filter((table) => !covered.includes(table)), []);
});
