export const D1_BOUND_PARAMETER_LIMIT = 100;
const PARAMETERS_RESERVED_FOR_OTHER_CONDITIONS = 10;
const USABLE_PARAMETERS = D1_BOUND_PARAMETER_LIMIT - PARAMETERS_RESERVED_FOR_OTHER_CONDITIONS;

function chunk<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

export function chunkForInClause<T>(values: readonly T[]): T[][] {
  return chunk(values, USABLE_PARAMETERS);
}

export function chunkRowsForInsert<Row extends Record<string, unknown>>(
  rows: readonly Row[],
): Row[][] {
  const columns = Math.max(1, ...rows.map((row) => Object.keys(row).length));
  return chunk(rows, Math.floor(USABLE_PARAMETERS / columns));
}
