import { type BatchItem, db, sql, type SQL, type SQLWrapper } from "#backend/db";

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export function contains(column: SQLWrapper, keyword: string): SQL {
  return sql`${column} LIKE ${`%${escapeLike(keyword)}%`} ESCAPE '\\'`;
}

export async function runBatch(statements: BatchItem<"sqlite">[]): Promise<void> {
  const [first, ...rest] = statements;
  if (first) await db.batch([first, ...rest]);
}
