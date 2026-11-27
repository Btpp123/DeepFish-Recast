export type AnnotationQuality =
  | 'blunder'
  | 'mistake'
  | 'inaccuracy'
  | 'good'
  | null;

export interface Annotation {
  evalCp: number | null;
  evalMate: number | null;
  clkMs: number | null;
  quality: AnnotationQuality;
  comment: string;
  source: 'pgn' | 'none';
}

export interface MoveNode {
  ply: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  beforeFen: string;
  afterFen: string;
  annotation: Annotation;
}

export interface GameDoc {
  headers: Record<string, string>;
  startFen: string;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  moves: MoveNode[];
  source: 'paste' | 'sample' | 'file';
}

export interface Branch {
  id: number;
  atPly: number;
  moves: MoveNode[];
}
