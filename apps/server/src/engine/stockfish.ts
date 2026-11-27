import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';

import type { EngineAnalysis, EngineAnalyzeOptions, EngineService } from './types.js';
import { EngineError } from './types.js';
import { shapeAnalysis } from './shape.js';
import type { RawEngineLine, RawEngineResult } from './shape.js';

export interface StockfishOptions {
  exePath: string;
  threads: number;
  hashMb: number;
  defaultTimeoutMs: number;
}

interface SearchState {
  lines: Map<number, RawEngineLine>;
  resolve: (raw: RawEngineResult) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function numberFrom(line: string, pattern: RegExp): number {
  const match = pattern.exec(line);
  return match?.[1] ? Number(match[1]) : 0;
}

/**
 * Stockfish UCI 驱动。
 *
 * 这一层的关键约定：
 * - 所有请求串行，一次只允许一个 `position/go`；
 * - 收到 `bestmove` 才算这次分析结束；
 * - 软超时只发 `stop`，拿已算出的结果；连 `bestmove` 都等不到才报 ENGINE_TIMEOUT；
 * - 对外返回的分数一律是白方视角。
 */
export class StockfishEngine implements EngineService {
  readonly name = 'Stockfish';

  private readonly exePath: string;
  private readonly threads: number;
  private readonly hashMb: number;
  private readonly defaultTimeoutMs: number;

  private proc: ChildProcessWithoutNullStreams | null = null;
  private outBuf = '';
  private starting: Promise<void> | null = null;
  private uciWaiters: Array<() => void> = [];
  private readyWaiters: Array<() => void> = [];
  private current: SearchState | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(options: StockfishOptions) {
    this.exePath = options.exePath;
    this.threads = options.threads;
    this.hashMb = options.hashMb;
    this.defaultTimeoutMs = options.defaultTimeoutMs;
  }

  isAvailable(): boolean {
    try {
      return fs.existsSync(this.exePath);
    } catch {
      return false;
    }
  }

  analyze(fen: string, options: EngineAnalyzeOptions): Promise<EngineAnalysis> {
    const depth = clamp(options.depth || 16, 4, 30);
    const multipv = clamp(options.multipv || 1, 1, 3);
    const timeoutMs = clamp(options.timeoutMs || this.defaultTimeoutMs, 500, 60000);

    const run = (): Promise<EngineAnalysis> =>
      this.analyzeNow(fen, depth, multipv, timeoutMs);
    const result = this.queue.then(run, run);
    this.queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  close(): void {
    const current = this.current;
    this.current = null;
    current?.reject(new EngineError('ENGINE_ERROR', '引擎已关闭'));
    this.teardown();
  }

  private async analyzeNow(
    fen: string,
    depth: number,
    multipv: number,
    timeoutMs: number,
  ): Promise<EngineAnalysis> {
    await this.ensureStarted();
    const startedAt = Date.now();

    const state: SearchState = {
      lines: new Map(),
      resolve: () => undefined,
      reject: () => undefined,
      timer: null,
    };

    try {
      const raw = await new Promise<RawEngineResult>((resolve, reject) => {
        state.resolve = resolve;
        state.reject = reject;
        this.current = state;

        state.timer = setTimeout(() => {
          this.send('stop');
          const fallback = setTimeout(() => {
            if (this.current !== state) return;
            this.current = null;
            state.reject(new EngineError(
              'ENGINE_TIMEOUT',
              `鳕鱼分析超时（${Math.round(timeoutMs / 1000)} 秒），已中止这次分析`,
            ));
          }, 3000);
          fallback.unref?.();
        }, timeoutMs);
        state.timer.unref?.();

        if (multipv > 1) this.send(`setoption name MultiPV value ${multipv}`);
        this.send(`position fen ${fen}`);
        this.send(`go depth ${depth}`);
      });

      const shaped = shapeAnalysis(fen, raw, depth);
      shaped.stats.wallMs = Date.now() - startedAt;
      return shaped;
    } finally {
      if (state.timer) clearTimeout(state.timer);
      if (this.current === state) this.current = null;
      if (multipv > 1) {
        this.send('setoption name MultiPV value 1');
        this.send('isready');
      }
    }
  }

  private ensureStarted(): Promise<void> {
    if (!this.isAvailable()) {
      throw new EngineError(
        'ENGINE_MISSING',
        '没找到 Stockfish 引擎',
        '把 stockfish-windows-x86-64-universal.exe 放进 stockfish/，或用 STOCKFISH_PATH 指定',
      );
    }
    if (this.starting) return this.starting;

    this.starting = new Promise<void>((resolve, reject) => {
      let settled = false;
      let startTimer: NodeJS.Timeout | null = null;

      const fail = (error: Error): void => {
        if (settled) return;
        settled = true;
        if (startTimer) clearTimeout(startTimer);
        this.teardown();
        reject(error);
      };

      let proc: ChildProcessWithoutNullStreams;
      try {
        proc = spawn(this.exePath, [], {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
        }) as ChildProcessWithoutNullStreams;
      } catch (error) {
        fail(new EngineError(
          'ENGINE_ERROR',
          `启动鳕鱼失败：${error instanceof Error ? error.message : String(error)}`,
        ));
        return;
      }

      this.proc = proc;

      proc.on('error', (error) => {
        fail(new EngineError('ENGINE_ERROR', `鳕鱼进程出错：${error.message}`));
      });

      proc.on('exit', (code) => {
        const current = this.current;
        this.current = null;
        current?.reject(new EngineError('ENGINE_ERROR', `鳕鱼进程退出了（code ${code ?? '?'}）`));
        this.starting = null;
        this.proc = null;
      });

      proc.stdout.on('data', (chunk: Buffer) => this.onData(chunk.toString('utf8')));
      proc.stderr.on('data', () => {
        // 引擎 stderr 不写日志：可能包含路径，也没有诊断价值。
      });

      this.uciWaiters.push(() => {
        this.send(`setoption name Threads value ${this.threads}`);
        this.send(`setoption name Hash value ${this.hashMb}`);
        this.send('isready');
        this.readyWaiters.push(() => {
          if (settled) return;
          settled = true;
          if (startTimer) clearTimeout(startTimer);
          resolve();
        });
      });

      this.send('uci');

      startTimer = setTimeout(() => {
        fail(new EngineError('ENGINE_ERROR', '鳕鱼启动超时：10 秒内没有收到 uciok'));
      }, 10000);
      startTimer.unref?.();
    });

    this.starting.catch(() => {
      this.starting = null;
    });

    return this.starting;
  }

  private teardown(): void {
    try {
      this.proc?.stdin.end();
    } catch {
      // ignore
    }
    try {
      this.proc?.kill();
    } catch {
      // ignore
    }
    this.proc = null;
    this.outBuf = '';
    this.starting = null;
    this.uciWaiters = [];
    this.readyWaiters = [];
  }

  private send(command: string): void {
    this.proc?.stdin.write(`${command}\n`);
  }

  private onData(text: string): void {
    this.outBuf += text;
    let index = this.outBuf.indexOf('\n');
    while (index >= 0) {
      const line = this.outBuf.slice(0, index).replace(/\r$/, '');
      this.outBuf = this.outBuf.slice(index + 1);
      this.onLine(line);
      index = this.outBuf.indexOf('\n');
    }
  }

  private onLine(line: string): void {
    if (!line) return;

    if (line === 'uciok') {
      const waiters = this.uciWaiters;
      this.uciWaiters = [];
      waiters.forEach((waiter) => waiter());
      return;
    }
    if (line === 'readyok') {
      const waiters = this.readyWaiters;
      this.readyWaiters = [];
      waiters.forEach((waiter) => waiter());
      return;
    }
    if (line.startsWith('info ')) {
      this.onInfo(line);
      return;
    }
    if (line.startsWith('bestmove')) {
      this.onBestMove(line);
    }
  }

  private onInfo(line: string): void {
    if (!this.current) return;
    if (line.includes(' lowerbound') || line.includes(' upperbound')) return;

    const pvMatch = / pv (.+)$/.exec(line);
    const scoreMatch = / score (cp|mate) (-?\d+)/.exec(line);
    if (!pvMatch?.[1] || !scoreMatch?.[1] || !scoreMatch[2]) return;

    const entry: RawEngineLine = {
      depth: numberFrom(line, / depth (\d+)/),
      multipv: numberFrom(line, / multipv (\d+)/) || 1,
      scoreType: scoreMatch[1] === 'mate' ? 'mate' : 'cp',
      scoreValue: Number(scoreMatch[2]),
      pv: pvMatch[1].trim().split(/\s+/),
      seldepth: numberFrom(line, / seldepth (\d+)/),
      nodes: numberFrom(line, / nodes (\d+)/),
      nps: numberFrom(line, / nps (\d+)/),
      timeMs: numberFrom(line, / time (\d+)/),
    };

    const previous = this.current.lines.get(entry.multipv);
    if (!previous || entry.depth >= previous.depth) {
      this.current.lines.set(entry.multipv, entry);
    }
  }

  private onBestMove(line: string): void {
    const current = this.current;
    if (!current) return;

    this.current = null;
    if (current.timer) clearTimeout(current.timer);

    const parts = line.split(/\s+/);
    current.resolve({
      bestMove: parts[1] && parts[1] !== '(none)' ? parts[1] : null,
      ponder: parts[3] ?? null,
      lines: [...current.lines.values()],
    });
  }
}
