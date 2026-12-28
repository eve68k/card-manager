import type { BrowserFiles } from "./browser-files.ts";

const FILE_PREFIX = "r2:";

export function browserR2(files: BrowserFiles): R2Bucket {
  const bucket = {
    async put(key: string, content: Uint8Array) {
      await files.put(FILE_PREFIX + key, content);
    },
    async get(key: string) {
      const body = await files.get(FILE_PREFIX + key);
      return body === undefined ? null : { body, httpEtag: `"${key}"` };
    },
    async delete(key: string) {
      await files.delete(FILE_PREFIX + key);
    },
  };
  return bucket as unknown as R2Bucket;
}
