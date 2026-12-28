import {
  DEFAULT_R2_USAGE_THRESHOLDS,
  R2_USAGE_KV_KEY,
  type R2UsageSnapshot,
} from "#features/storage-usage/server";

function unusedStorage(): R2UsageSnapshot {
  return {
    checkedAt: new Date().toISOString(),
    usage: { storageBytes: 0, classAOperations: 0, classBOperations: 0 },
    thresholds: DEFAULT_R2_USAGE_THRESHOLDS,
  };
}

export function kvReportingUnusedStorage(): KVNamespace {
  const namespace = {
    get: async (key: string) => (key === R2_USAGE_KV_KEY ? JSON.stringify(unusedStorage()) : null),
  };
  return namespace as unknown as KVNamespace;
}
