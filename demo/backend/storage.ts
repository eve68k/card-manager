import { browserFiles } from "./browser-files.ts";

const FILE_PREFIX = "r2:";

export const storage = {
  async put(key: string, content: Uint8Array) {
    await (await browserFiles()).put(FILE_PREFIX + key, content);
  },
  async get(key: string) {
    const body = await (await browserFiles()).get(FILE_PREFIX + key);
    return body === undefined ? null : { body, httpEtag: `"${key}"` };
  },
  async delete(key: string) {
    await (await browserFiles()).delete(FILE_PREFIX + key);
  },
};
