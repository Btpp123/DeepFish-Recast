import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import dotenv from 'dotenv';

const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const ENV_PATH = path.join(REPO_ROOT, '.env');

let envLoaded = false;

/** 只加载一次仓库根目录的 .env；调用方拿不到密钥本身。 */
export function loadEnv(): void {
  if (envLoaded) return;
  dotenv.config({ path: ENV_PATH, override: false });
  envLoaded = true;
}

export interface RuntimeConfig {
  host: string;
  port: number;
  version: string;
  enginePath: string;
  llmConfigured: boolean;
}

/**
 * 每次调用都重新读 process.env。
 * 这样开发者保存 .env 后，下一次请求（或下一次健康检查）就能看到新状态。
 */
export function getRuntimeConfig(): RuntimeConfig {
  loadEnv();

  const rawPort = Number(process.env.PORT ?? 3001);
  const engineFromEnv = process.env.STOCKFISH_PATH?.trim();

  return {
    host: process.env.HOST?.trim() || '127.0.0.1',
    port: Number.isInteger(rawPort) && rawPort > 0 ? rawPort : 3001,
    version: process.env.npm_package_version || '2.0.0-alpha.1',
    enginePath: engineFromEnv
      || path.join(REPO_ROOT, 'stockfish', 'stockfish-windows-x86-64-universal.exe'),
    llmConfigured: Boolean(process.env.DEEPSEEK_API_KEY?.trim()),
  };
}

export function engineAvailable(): boolean {
  try {
    return fs.existsSync(getRuntimeConfig().enginePath);
  } catch {
    return false;
  }
}
