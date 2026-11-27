import { getRuntimeConfig } from '../config/env.js';
import { StockfishEngine } from './stockfish.js';
import type { EngineService } from './types.js';

let singleton: EngineService | null = null;

export function getEngine(): EngineService {
  if (singleton) return singleton;

  const config = getRuntimeConfig();
  singleton = new StockfishEngine({
    exePath: config.enginePath,
    threads: config.sfThreads,
    hashMb: config.sfHashMb,
    defaultTimeoutMs: config.sfTimeoutMs,
  });
  return singleton;
}

export function closeEngine(): void {
  singleton?.close();
  singleton = null;
}

export type { EngineService } from './types.js';
