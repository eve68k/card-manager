import type { Database, SqlValue } from "sql.js";

export type BrowserD1 = {
  binding: D1Database;
  exec(sql: string): void;
  export(): Uint8Array;
};

const ENFORCE_FOREIGN_KEYS_LIKE_D1 = "PRAGMA foreign_keys = ON";

export function browserD1(database: Database): BrowserD1 {
  database.run(ENFORCE_FOREIGN_KEYS_LIKE_D1);

  function rowsOf(query: string, values: SqlValue[]): { columns: string[]; rows: SqlValue[][] } {
    const statement = database.prepare(query);
    try {
      statement.bind(values);
      const rows: SqlValue[][] = [];
      while (statement.step()) rows.push(statement.get());
      return { columns: statement.getColumnNames(), rows };
    } finally {
      statement.free();
    }
  }

  function prepare(query: string, values: SqlValue[] = []) {
    const all = () => {
      const { columns, rows } = rowsOf(query, values);
      const results = rows.map((row) =>
        Object.fromEntries(columns.map((column, index) => [column, row[index]])),
      );
      return { results, success: true, meta: {} };
    };
    return {
      bind: (...bound: SqlValue[]) => prepare(query, bound),
      all: async () => all(),
      run: async () => all(),
      raw: async () => rowsOf(query, values).rows,
      executeNow: all,
    };
  }

  const session = {
    prepare: (query: string) => prepare(query),
    async batch(statements: ReturnType<typeof prepare>[]) {
      database.run("BEGIN");
      try {
        const results = statements.map((statement) => statement.executeNow());
        database.run("COMMIT");
        return results;
      } catch (error) {
        database.run("ROLLBACK");
        throw error;
      }
    },
    getBookmark: () => null,
  };

  return {
    binding: { ...session, withSession: () => session } as unknown as D1Database,
    exec: (sql) => void database.exec(sql),
    export: () => {
      const bytes = database.export();
      database.run(ENFORCE_FOREIGN_KEYS_LIKE_D1);
      return bytes;
    },
  };
}
