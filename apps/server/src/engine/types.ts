import type { AnalyzeResult } from '@deepfish/contracts';

export interface EngineAnalyzeOptions {
  depth: number;
  multipv: number;
  timeoutMs: number;
}

export type EngineAnalysis = AnalyzeResult;

export type EngineErrorCode =
  | 'ENGINE_MISSING'
  | 'ENGINE_TIMEOUT'
  | 'ENGINE_ERROR';

export class EngineError extends Error {
  readonly code: EngineErrorCode;
  readonly hint?: string;

  constructor(code: EngineErrorCode, message: string, hint?: string) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
    if (hint) this.hint = hint;
  }
}

export interface EngineService {
  readonly name: string;
  /** 只检查可用性，不启动引擎进程 */
  isAvailable(): boolean;
  analyze(fen: string, options: EngineAnalyzeOptions): Promise<EngineAnalysis>;
  close(): void;
}
