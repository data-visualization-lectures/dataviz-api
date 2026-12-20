// api/_lib/fake-entitlement-db.ts
//
// テスト専用。権限判定が読む Supabase のテーブルをメモリ上で再現する。
// eq / in / like / neq / lt / is / or は実際に行を絞り込み、select は指定した列だけを返す。
// 問い合わせの条件や列を変えると、テストの結果も変わる。

export type Row = Record<string, any>;

const TABLES = [
  "subscriptions",
  "service_trials",
  "academia_domains",
  "group_members",
  "groups",
  "plans",
  "profiles",
] as const;

export type TableName = (typeof TABLES)[number];

export interface RecordedUpdate {
  table: TableName;
  values: Row;
  matched: number;
}

type QueryResult = { data: any; error: { message: string } | null };

/**
 * PostgREST の or() 条件（"col.op.value,col.op.value"）を解釈する。
 * テストで使う eq / is だけに対応し、値の "" は空文字、is.null は null として扱う。
 */
function parseOrFilter(expression: string): (row: Row) => boolean {
  const conditions = expression.split(",").map((part) => {
    const match = /^([a-z_]+)\.(eq|is)\.(.*)$/.exec(part.trim());
    if (!match) {
      throw new Error(`FakeEntitlementDb: unsupported or() condition "${part}"`);
    }
    const [, column, op, rawValue] = match;
    if (op === "is") {
      if (rawValue !== "null") {
        throw new Error(`FakeEntitlementDb: unsupported is value "${rawValue}"`);
      }
      return (row: Row) => (row[column] ?? null) === null;
    }
    const value = rawValue === '""' ? "" : rawValue;
    return (row: Row) => row[column] === value;
  });
  return (row) => conditions.some((condition) => condition(row));
}

function likeToRegExp(pattern: string): RegExp {
  const source = pattern
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/%/g, ".*")
    .replace(/_/g, ".");
  return new RegExp(`^${source}$`);
}

export function daysFromNow(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export class FakeEntitlementDb {
  readonly tables: Record<TableName, Row[]>;
  /** ここに入れたテーブルは select が失敗する。 */
  readonly failingSelects = new Set<TableName>();
  /** ここに入れたテーブルは update が失敗する。 */
  readonly failingUpdates = new Set<TableName>();
  readonly updates: RecordedUpdate[] = [];

  constructor(seed: Partial<Record<TableName, Row[]>> = {}) {
    this.tables = Object.fromEntries(
      TABLES.map((table) => [table, (seed[table] ?? []).map((row) => ({ ...row }))]),
    ) as Record<TableName, Row[]>;
  }

  rows(table: TableName): Row[] {
    return this.tables[table];
  }

  from(tableName: string) {
    if (!(TABLES as readonly string[]).includes(tableName)) {
      throw new Error(`FakeEntitlementDb: unexpected table "${tableName}"`);
    }
    const table = tableName as TableName;
    const db = this;
    const filters: Array<(row: Row) => boolean> = [];
    let columns = "*";
    let updateValues: Row | null = null;

    const run = (): QueryResult => {
      const matched = db.tables[table].filter((row) =>
        filters.every((filter) => filter(row)),
      );

      if (updateValues) {
        if (db.failingUpdates.has(table)) {
          return { data: null, error: { message: `${table} update failed` } };
        }
        for (const row of matched) {
          Object.assign(row, updateValues);
        }
        db.updates.push({ table, values: updateValues, matched: matched.length });
        return { data: matched.map((row) => db.project(row, columns)), error: null };
      }

      if (db.failingSelects.has(table)) {
        return { data: null, error: { message: `${table} select failed` } };
      }
      return { data: matched.map((row) => db.project(row, columns)), error: null };
    };

    const builder = {
      select(selected = "*") {
        columns = selected;
        return builder;
      },
      update(values: Row) {
        updateValues = values;
        return builder;
      },
      eq(column: string, value: unknown) {
        filters.push((row) => row[column] === value);
        return builder;
      },
      neq(column: string, value: unknown) {
        filters.push((row) => row[column] !== value);
        return builder;
      },
      in(column: string, values: unknown[]) {
        filters.push((row) => values.includes(row[column]));
        return builder;
      },
      lt(column: string, value: string) {
        filters.push(
          (row) =>
            typeof row[column] === "string" &&
            new Date(row[column]).getTime() < new Date(value).getTime(),
        );
        return builder;
      },
      is(column: string, value: null) {
        filters.push((row) => (row[column] ?? null) === value);
        return builder;
      },
      or(expression: string) {
        filters.push(parseOrFilter(expression));
        return builder;
      },
      like(column: string, pattern: string) {
        const matcher = likeToRegExp(pattern);
        filters.push(
          (row) => typeof row[column] === "string" && matcher.test(row[column]),
        );
        return builder;
      },
      async maybeSingle(): Promise<QueryResult> {
        const result = run();
        if (result.error) {
          return result;
        }
        if (result.data.length > 1) {
          throw new Error(
            `FakeEntitlementDb: maybeSingle() matched ${result.data.length} rows in "${table}"`,
          );
        }
        return { data: result.data[0] ?? null, error: null };
      },
      then<T>(
        onFulfilled: (value: QueryResult) => T,
        onRejected?: (reason: unknown) => T,
      ) {
        return Promise.resolve().then(run).then(onFulfilled, onRejected);
      },
    };

    return builder;
  }

  private project(row: Row, columns: string): Row {
    if (columns.trim() === "*") {
      return { ...row };
    }

    const projected: Row = {};
    for (const column of columns.split(",").map((value) => value.trim())) {
      if (column === "groups(name)") {
        const group = this.tables.groups.find((entry) => entry.id === row.group_id);
        projected.groups = group ? { name: group.name } : null;
        continue;
      }
      projected[column] = row[column] ?? null;
    }
    return projected;
  }
}

// ---- テストデータ ----

export const TEST_USER_ID = "user-1";
export const PLAIN_EMAIL = "person@example.com";
export const ACADEMIA_EMAIL = "student@univ.example.ac.jp";
export const INACTIVE_ACADEMIA_EMAIL = "student@closed.example.ac.jp";

export const FUTURE = daysFromNow(10);
export const LATER = daysFromNow(40);
export const PAST = daysFromNow(-3);

/** 本人の subscriptions 行。既定は viz のみの active。 */
export function ownSubscription(overrides: Row = {}): Row {
  return {
    id: "sub-1",
    user_id: TEST_USER_ID,
    stripe_customer_id: "cus_test",
    plan_id: "viz_monthly_jpy",
    status: "active",
    current_period_end: FUTURE,
    past_due_grace_until: null,
    cancel_at_period_end: false,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-02T00:00:00.000Z",
    ...overrides,
  };
}

/** 所属グループの owner の契約。既定は active。 */
export function ownerSubscription(planId: string, overrides: Row = {}): Row {
  return {
    user_id: `owner-of-${planId}`,
    plan_id: planId,
    status: "active",
    current_period_end: FUTURE,
    ...overrides,
  };
}

/** 本人のサービス別トライアル。既定は期限内の trialing。 */
export function serviceTrial(scope: "viz" | "prep", overrides: Row = {}): Row {
  return {
    user_id: TEST_USER_ID,
    service_scope: scope,
    status: "trialing",
    started_at: daysFromNow(-1),
    current_period_end: FUTURE,
    expired_at: null,
    ...overrides,
  };
}

export interface EntitlementScenario {
  /** 本人の subscriptions 行 */
  own?: Row | null;
  /** 本人が member として所属するグループの owner の契約（1件につき1グループ） */
  owners?: Row[];
  trials?: Row[];
  profile?: Row | null;
}

export function seedScenario(scenario: EntitlementScenario = {}): FakeEntitlementDb {
  const owners = scenario.owners ?? [];
  return new FakeEntitlementDb({
    subscriptions: [...(scenario.own ? [scenario.own] : []), ...owners],
    service_trials: scenario.trials ?? [],
    // academia.ts は一覧を5分間キャッシュするので、どのテストでも同じ内容にする。
    academia_domains: [
      { domain: "*@univ.example.ac.jp", is_active: true },
      { domain: "*@closed.example.ac.jp", is_active: false },
    ],
    group_members: owners.flatMap((row, index) => [
      { group_id: `group-${index}`, user_id: TEST_USER_ID, role: "member" },
      { group_id: `group-${index}`, user_id: row.user_id, role: "owner" },
    ]),
    groups: owners.map((_row, index) => ({ id: `group-${index}`, name: `Team ${index}` })),
    plans: [
      { id: "viz_monthly_jpy", scope: "viz" },
      { id: "prep_monthly_jpy", scope: "prep" },
      { id: "bundle_monthly_jpy", scope: "bundle" },
      { id: "team_viz_test", scope: "viz" },
      { id: "team_prep_test", scope: "prep" },
      { id: "team_bundle_test", scope: "bundle" },
    ],
    profiles: scenario.profile ? [scenario.profile] : [],
  });
}
