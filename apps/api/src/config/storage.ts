import path from "node:path";
import type { ExpressEnv } from "./env.ts";

export interface StorageConfig {
  type: "local";
  root: string;
  maxFileSize: number;
}

export function storageConfig(env: ExpressEnv): StorageConfig {
  return {
    type: env.STORAGE_TYPE,
    root: path.resolve(env.LOCAL_STORAGE_PATH),
    maxFileSize: env.MAX_FILE_SIZE,
  };
}
