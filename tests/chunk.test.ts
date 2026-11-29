import { describe, expect, it } from "vite-plus/test";
import {
  chunkForInClause,
  chunkRowsForInsert,
  D1_BOUND_PARAMETER_LIMIT,
} from "../src/repository/chunk";

function boundParameters(rows: readonly Record<string, unknown>[]): number {
  return rows.reduce((sum, row) => sum + Object.keys(row).length, 0);
}

describe("chunkForInClause", () => {
  it("他の条件の分を残して、IN句に渡す値をD1の束縛上限未満に分ける", () => {
    const ids = Array.from({ length: 250 }, (_, i) => i);
    const chunks = chunkForInClause(ids);
    expect(chunks.flat()).toEqual(ids);
    for (const part of chunks) expect(part.length).toBeLessThan(D1_BOUND_PARAMETER_LIMIT);
  });

  it("空の配列では問い合わせを作らない", () => {
    expect(chunkForInClause([])).toEqual([]);
  });
});

describe("chunkRowsForInsert", () => {
  it("1行あたりの列数に応じて、1文で束縛する値がD1の上限を超えないよう分ける", () => {
    const rows = Array.from({ length: 100 }, (_, i) => ({
      contactId: 1,
      service: "x",
      handle: `h${i}`,
    }));
    const chunks = chunkRowsForInsert(rows);
    expect(chunks.flat()).toEqual(rows);
    for (const part of chunks) {
      expect(boundParameters(part)).toBeLessThanOrEqual(D1_BOUND_PARAMETER_LIMIT);
    }
  });

  it("空の配列ではINSERT文を作らない", () => {
    expect(chunkRowsForInsert([])).toEqual([]);
  });
});
