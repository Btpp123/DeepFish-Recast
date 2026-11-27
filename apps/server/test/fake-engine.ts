import type { AnalyzeResult } from '@deepfish/contracts';

import type {
  EngineAnalysis,
  EngineAnalyzeOptions,
  EngineService,
} from '../src/engine/types.js';

export function makeAnalysis(fen: string): AnalyzeResult {
  const turn = fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
  return {
    fen,
    turn,
    score: { type: 'cp', value: 28, text: '+0.28' },
    best: { uci: 'e2e4', san: 'e4', from: 'e2', to: 'e4' },
    pvSan: ['e4', 'c5', 'Nf3'],
    alternatives: [
      {
        rank: 2,
        move: { uci: 'd2d4', san: 'd4', from: 'd2', to: 'd4' },
        score: { type: 'cp', value: 18, text: '+0.18' },
        pvSan: ['d4', 'd5'],
      },
    ],
    stats: {
      depth: 16,
      seldepth: 20,
      nodes: 12345,
      nps: 1000000,
      timeMs: 12,
      wallMs: 20,
    },
  };
}

export class FakeEngine implements EngineService {
  readonly name = 'FakeFish';

  available = true;
  failure: Error | null = null;
  calls: Array<{ fen: string; options: EngineAnalyzeOptions }> = [];

  isAvailable(): boolean {
    return this.available;
  }

  async analyze(fen: string, options: EngineAnalyzeOptions): Promise<EngineAnalysis> {
    this.calls.push({ fen, options });
    if (this.failure) throw this.failure;
    return makeAnalysis(fen);
  }

  close(): void {
    // nothing to close
  }
}
