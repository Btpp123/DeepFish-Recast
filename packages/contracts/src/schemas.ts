import { z } from 'zod';

export const colorSchema = z.enum(['w', 'b']);
export type Color = z.infer<typeof colorSchema>;

export const apiErrorCodeSchema = z.enum([
  'BAD_REQUEST',
  'NOT_FOUND',
  'BAD_FEN',
  'ENGINE_MISSING',
  'ENGINE_TIMEOUT',
  'ENGINE_ERROR',
  'NO_KEY',
  'UPSTREAM_AUTH',
  'UPSTREAM_BALANCE',
  'UPSTREAM_RATE_LIMIT',
  'UPSTREAM_TIMEOUT',
  'UPSTREAM_ERROR',
  'NETWORK',
  'INTERNAL_ERROR',
]);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorSchema = z
  .object({
    code: apiErrorCodeSchema,
    message: z.string().min(1),
    hint: z.string().min(1).optional(),
  })
  .strict();
export type ApiError = z.infer<typeof apiErrorSchema>;

export const fenSchema = z
  .string()
  .trim()
  .min(1, '局面不能为空')
  .max(120, '局面（FEN）过长')
  .refine((value) => value.split(/\s+/).length === 6, {
    message: '局面（FEN）必须包含 6 个字段',
  });
export type Fen = z.infer<typeof fenSchema>;

export const scoreSchema = z
  .object({
    type: z.enum(['cp', 'mate']),
    value: z.number().int(),
    text: z.string().min(1),
  })
  .strict();
export type Score = z.infer<typeof scoreSchema>;

export const engineMoveSchema = z
  .object({
    uci: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/),
    san: z.string().min(1).max(12),
    from: z.string().regex(/^[a-h][1-8]$/),
    to: z.string().regex(/^[a-h][1-8]$/),
  })
  .strict()
  .refine((move) => move.uci.slice(0, 2) === move.from && move.uci.slice(2, 4) === move.to, {
    message: 'uci 与 from/to 不一致',
  });
export type EngineMove = z.infer<typeof engineMoveSchema>;

export const engineLineSchema = z
  .object({
    rank: z.number().int().min(1).max(3),
    move: engineMoveSchema,
    score: scoreSchema.nullable(),
    pvSan: z.array(z.string().min(1).max(12)),
  })
  .strict();
export type EngineLine = z.infer<typeof engineLineSchema>;

export const analyzeRequestSchema = z
  .object({
    fen: fenSchema,
    depth: z.number().int().min(4).max(30).optional(),
    multipv: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    timeoutMs: z.number().int().min(500).max(15000).optional(),
  })
  .strict();
export type AnalyzeRequest = z.infer<typeof analyzeRequestSchema>;

export const analyzeResultSchema = z
  .object({
    fen: fenSchema,
    turn: colorSchema,
    score: scoreSchema.nullable(),
    best: engineMoveSchema.nullable(),
    pvSan: z.array(z.string().min(1).max(12)),
    alternatives: z.array(engineLineSchema).max(2),
    stats: z
      .object({
        depth: z.number().int().min(0),
        seldepth: z.number().int().min(0).nullable(),
        nodes: z.number().int().min(0).nullable(),
        nps: z.number().int().min(0).nullable(),
        timeMs: z.number().int().min(0).nullable(),
        wallMs: z.number().int().min(0),
      })
      .strict(),
  })
  .strict();
export type AnalyzeResult = z.infer<typeof analyzeResultSchema>;

export const evaluateRequestSchema = z
  .object({
    fens: z.array(fenSchema).min(1).max(40),
    depth: z.number().int().min(4).max(24).optional(),
    timeoutMs: z.number().int().min(500).max(15000).optional(),
  })
  .strict();
export type EvaluateRequest = z.infer<typeof evaluateRequestSchema>;

export const evaluateItemSchema = z.discriminatedUnion('ok', [
  z
    .object({
      fen: fenSchema,
      ok: z.literal(true),
      score: scoreSchema.nullable(),
      best: engineMoveSchema.nullable(),
    })
    .strict(),
  z
    .object({
      fen: fenSchema,
      ok: z.literal(false),
      error: apiErrorSchema,
    })
    .strict(),
]);
export type EvaluateItem = z.infer<typeof evaluateItemSchema>;

export const evaluateDataSchema = z
  .object({
    depth: z.number().int().min(4).max(24),
    elapsedMs: z.number().int().min(0),
    results: z.array(evaluateItemSchema).min(1).max(40),
  })
  .strict();
export type EvaluateData = z.infer<typeof evaluateDataSchema>;

export const engineSnapshotSchema = z
  .object({
    score: scoreSchema.nullable(),
    best: engineMoveSchema.nullable(),
    bestBeforeSan: z.string().min(1).max(12).nullable().optional(),
    pvSan: z.array(z.string().min(1).max(12)),
    alternatives: z.array(engineLineSchema).max(2),
    depth: z.number().int().min(0),
  })
  .strict();
export type EngineSnapshot = z.infer<typeof engineSnapshotSchema>;

const swingSchema = z
  .object({
    beforeCp: z.number().int().nullable(),
    beforeMate: z.number().int().nullable(),
    afterCp: z.number().int().nullable(),
    afterMate: z.number().int().nullable(),
  })
  .strict();

const recapSchema = z
  .object({
    ply: z.number().int().min(1),
    san: z.string().min(1).max(12),
    text: z.string().min(1).max(60),
  })
  .strict();

export const explainRequestSchema = z
  .object({
    fen: fenSchema,
    beforeFen: fenSchema,
    prevFen: fenSchema.optional(),
    prevSan: z.string().min(1).max(12).optional(),
    ply: z.number().int().min(1),
    san: z.string().min(1).max(12),
    color: colorSchema,
    engine: engineSnapshotSchema.nullable().optional(),
    engineBefore: engineSnapshotSchema.nullable().optional(),
    swing: swingSchema.nullable().optional(),
    opening: z.array(z.string().min(1).max(12)).max(20),
    history: z.array(z.string().min(1).max(12)).max(12),
    annotation: z.string().max(400).optional(),
    recap: z.array(recapSchema).max(5).optional(),
    question: z.string().max(400).optional(),
    gameOver: z.boolean().optional(),
    dryRun: z.boolean().optional(),
  })
  .strict();
export type ExplainRequest = z.infer<typeof explainRequestSchema>;

export const explainMetaSchema = z
  .object({
    moveVerified: z.boolean(),
    isForced: z.boolean(),
    playedIsTop: z.boolean(),
    hasAlternatives: z.boolean(),
    hasPrev: z.boolean(),
    playedAnchor: z.string().nullable(),
    replyAnchor: z.string().nullable(),
    motifs: z.array(z.string()),
    knowledgeGames: z.array(z.string()),
  })
  .strict();
export type ExplainMeta = z.infer<typeof explainMetaSchema>;

export const explainDataSchema = z
  .object({
    text: z.string().min(1),
    point: z.string().max(60),
    model: z.string().min(1),
    attempts: z.number().int().min(1),
    elapsedMs: z.number().int().min(0),
    usage: z
      .object({
        prompt_tokens: z.number().int().min(0),
        completion_tokens: z.number().int().min(0),
        total_tokens: z.number().int().min(0),
      })
      .strict()
      .optional(),
    meta: explainMetaSchema,
  })
  .strict();
export type ExplainData = z.infer<typeof explainDataSchema>;

export const explainDryRunSchema = z
  .object({
    system: z.string().min(1),
    user: z.string().min(1),
    meta: explainMetaSchema,
  })
  .strict();
export type ExplainDryRunData = z.infer<typeof explainDryRunSchema>;

export const healthDataSchema = z
  .object({
    server: z.literal('ok'),
    version: z.string().min(1),
    engine: z.object({ available: z.boolean() }).strict(),
    llm: z.object({ configured: z.boolean() }).strict(),
  })
  .strict();
export type HealthData = z.infer<typeof healthDataSchema>;

export type ApiResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiError };

export function apiResponseSchema<T extends z.ZodTypeAny>(data: T) {
  return z.union([
    z.object({ ok: z.literal(true), data }).strict(),
    z.object({ ok: z.literal(false), error: apiErrorSchema }).strict(),
  ]);
}

/**
 * 这些字段不允许出现在任何返回给浏览器的响应里。
 * 注意：`key` 只在这个安全语义下禁用，不代表业务对象不能有同名概念。
 */
export const FORBIDDEN_KEY_FIELDS = [
  'key',
  'apiKey',
  'api_key',
  'keyLength',
  'keyPreview',
  'keyPrefix',
  'keySuffix',
  'secret',
  'prefix',
  'suffix',
] as const;
