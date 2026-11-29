import assert from 'node:assert/strict';
import test from 'node:test';

import type { EngineSnapshot } from '@deepfish/contracts';

import { buildFacts, pieceMapOf } from '../src/coach/facts.js';
import type { BuildFactsInput } from '../src/coach/facts.js';
import { buildExplainPrompt } from '../src/coach/prompt.js';

const BEFORE_QXA1 = '2kr1bnr/ppp1pppp/2n5/3P4/2P5/4BB2/Pq3PPP/RN1Q1RK1 b - - 1 10';
const AFTER_QXA1 = '2kr1bnr/ppp1pppp/2n5/3P4/2P5/4BB2/P4PPP/qN1Q1RK1 w - - 0 11';
const AFTER_E5 = '2kr1bnr/ppp2ppp/2n5/3Pp3/2P5/4BB2/Pq3PPP/RN1Q1RK1 w - - 0 11';
const BEFORE_OO = '2kr1bnr/ppp1pppp/2n5/3P4/2P5/4BB2/Pq3PPP/RN1QK2R w KQ - 0 10';
const AFTER_OO = '2kr1bnr/ppp1pppp/2n5/3P4/2P5/4BB2/Pq3PPP/RN1Q1RK1 b - - 1 10';

const KNOWLEDGE = { text: '', tags: [], motifs: [], games: [] };

function snapshot(
  score: number,
  best: { uci: string; san: string; from: string; to: string } | null,
  alternatives: EngineSnapshot['alternatives'] = [],
  pvSan?: string[],
): EngineSnapshot {
  return {
    score: { type: 'cp', value: score, text: `${score >= 0 ? '+' : ''}${(score / 100).toFixed(2)}` },
    best,
    pvSan: pvSan ?? (best ? [best.san] : []),
    alternatives,
    depth: 18,
  };
}

function line(
  rank: 2 | 3,
  uci: string,
  san: string,
  from: string,
  to: string,
  score: number,
): EngineSnapshot['alternatives'][number] {
  return {
    rank,
    move: { uci, san, from, to },
    score: { type: 'cp', value: score, text: `${score >= 0 ? '+' : ''}${(score / 100).toFixed(2)}` },
    pvSan: [san],
  };
}

function input(overrides: Partial<BuildFactsInput>): BuildFactsInput {
  return {
    fen: AFTER_QXA1,
    beforeFen: BEFORE_QXA1,
    prevFen: null,
    prevSan: null,
    san: 'Qxa1',
    ply: 20,
    color: 'b',
    engine: null,
    engineBefore: null,
    swing: null,
    history: [],
    opening: [],
    annotation: null,
    recap: [],
    question: null,
    gameOver: false,
    ...overrides,
  };
}

// 参考数据来自 Stockfish depth 18：走前白方 +3.35，走后白方 +7.99，最佳 Ne5。
const ENGINE_BEFORE = snapshot(
  335,
  { uci: 'c6e5', san: 'Ne5', from: 'c6', to: 'e5' },
  [
    line(2, 'e7e5', 'e5', 'e7', 'e5', 345),
    line(3, 'c6a5', 'Na5', 'c6', 'a5', 512),
  ],
);
const ENGINE_AFTER_QXA1 = snapshot(
  799,
  { uci: 'c6b8', san: 'Nb8', from: 'c6', to: 'b8' },
);

test('Qxa1 facts keep the direction of every attack', () => {
  const facts = buildFacts(input({
    engine: ENGINE_AFTER_QXA1,
    engineBefore: ENGINE_BEFORE,
  }));

  assert.ok(facts.line);
  const attacks = facts.line.movedPieceAttacks.join(' | ');
  assert.match(attacks, /a1 的黑后 能吃到 b1 的白马（Qxb1）/);
  assert.match(attacks, /a1 的黑后 能吃到 a2 的白兵（Qxa2）/);
  // 不允许出现“b1 的马打 a1”这种反向表述。
  assert.doesNotMatch(attacks, /b1[^|]*能吃到[^|]*a1/);

  // 黑后没有被攻击，所以既不需要“谁保护它”，也不可能悬着。
  assert.deepEqual(facts.line.movedPieceProtects, []);
  assert.equal(facts.line.hanging, false);

  // a2 的兵没人保护（a1 的后盯着，白方吃回来不合法）；b1 的马有 d1 的后守。
  assert.ok(facts.loose.white.some((piece) => piece.square === 'a2'));
  assert.ok(!facts.loose.white.some((piece) => piece.square === 'b1'));
  assert.ok(!facts.loose.black.some((piece) => piece.square === 'a1'));
});

test('Qxa1 prompt never says the b1 knight attacks a1', () => {
  const facts = buildFacts(input({
    engine: ENGINE_AFTER_QXA1,
    engineBefore: ENGINE_BEFORE,
  }));
  const prompt = buildExplainPrompt(facts, KNOWLEDGE, { moveVerified: true });

  assert.match(prompt.user, /a1 的黑后 能吃到 b1 的白马（Qxb1）/);
  assert.doesNotMatch(prompt.user, /b1[^\n]*能吃到[^\n]*a1/);
  assert.doesNotMatch(prompt.user, /b1[^\n]*攻击[^\n]*a1/);
  assert.match(prompt.user, /实际这步：不在引擎给出的候选里/);
  assert.doesNotMatch(prompt.system, /用第二人称/);
  assert.match(prompt.system, /不使用“你 \/ 对手 \/ 他”/);
});

test('Qxa1 is flagged as a material-vs-engine conflict', () => {
  const facts = buildFacts(input({
    engine: ENGINE_AFTER_QXA1,
    engineBefore: ENGINE_BEFORE,
  }));

  assert.ok(facts.conflict);
  assert.equal(facts.conflict.kind, 'material-vs-engine');
  assert.match(facts.conflict.text, /子力/);
  assert.match(facts.conflict.text, /无法简单解释/);

  assert.equal(facts.playedVerdict, 'blunder');
  assert.equal(facts.shouldNotCriticize, false);

  const prompt = buildExplainPrompt(facts, KNOWLEDGE, { moveVerified: true });
  assert.match(prompt.user, /【证据冲突】/);
  assert.match(prompt.user, /无法简单解释/);
});

const PREV_QXE7 = 'r3k2r/pppqbpp1/2n1p3/2Pp1bBp/3Pn3/PQ2PN1P/1P3PP1/RN2KB1R w KQkq - 3 11';
const BEFORE_QXE7 = 'r3k2r/pppqBpp1/2n1p3/2Pp1b1p/3Pn3/PQ2PN1P/1P3PP1/RN2KB1R b KQkq - 0 11';
const AFTER_QXE7 = 'r3k2r/ppp1qpp1/2n1p3/2Pp1b1p/3Pn3/PQ2PN1P/1P3PP1/RN2KB1R w KQkq - 0 12';

const ENGINE_BEFORE_QXE7 = snapshot(
  44,
  { uci: 'e8e7', san: 'Kxe7', from: 'e8', to: 'e7' },
  [
    {
      rank: 2,
      move: { uci: 'c6e7', san: 'Nxe7', from: 'c6', to: 'e7' },
      score: { type: 'cp', value: 80, text: '+0.80' },
      pvSan: ['Nxe7', 'O-O'],
    },
    {
      rank: 3,
      move: { uci: 'c6a5', san: 'Na5', from: 'c6', to: 'a5' },
      score: { type: 'cp', value: 232, text: '+2.32' },
      pvSan: ['Na5'],
    },
  ],
  ['Kxe7', 'Bb5', 'a6', 'Ba4'],
);
const ENGINE_AFTER_QXE7 = snapshot(
  587,
  { uci: 'b3b7', san: 'Qxb7', from: 'b3', to: 'b7' },
  [
    {
      rank: 2,
      move: { uci: 'd1b3', san: 'Qb3', from: 'd1', to: 'b3' },
      score: { type: 'cp', value: 400, text: '+4.00' },
      pvSan: ['Qb3', 'Qxb3'],
    },
  ],
  ['Qxb7', 'O-O', 'Qxc6', 'a5'],
);

test('a recapture is described as an exchange, not an unexplained conflict', () => {
  const facts = buildFacts(input({
    fen: AFTER_QXE7,
    beforeFen: BEFORE_QXE7,
    prevFen: PREV_QXE7,
    prevSan: 'Bxe7',
    san: 'Qxe7',
    ply: 22,
    engine: ENGINE_AFTER_QXE7,
    engineBefore: ENGINE_BEFORE_QXE7,
    swing: { beforeCp: 44, beforeMate: null, afterCp: 587, afterMate: null },
  }));

  assert.ok(facts.exchange);
  assert.equal(facts.exchange.isRecapture, true);
  assert.equal(facts.exchange.netMaterialForMover, 0);
  assert.match(facts.exchange.text, /兑子/);
  assert.equal(facts.conflict, null);

  // Qxb7 不是只吃一个兵：它同时盯住 a8 的车和 c6 的马，两处都吃不回来。
  assert.ok(facts.engineEffect);
  assert.equal(facts.engineEffect.doubleAttack, true);
  const targets = facts.engineEffect.attackTargets.map((target) => target.san);
  const freeTargets = facts.engineEffect.attackTargets
    .filter((target) => target.recaptureBy.length === 0)
    .map((target) => target.san);
  assert.ok(freeTargets.some((san) => san.startsWith('Qxa8')));
  assert.ok(freeTargets.some((san) => san.startsWith('Qxc6')));

  const prompt = buildExplainPrompt(facts, KNOWLEDGE, { moveVerified: true });
  assert.match(prompt.user, /【兑子】/);
  assert.match(prompt.user, /这一步是兑子/);
  assert.doesNotMatch(prompt.user, /^【证据冲突】$/m);
  assert.doesNotMatch(prompt.user, /事实卡里的后续和战术事实都对不上/);
  assert.doesNotMatch(prompt.user, /不是白丢/);
  assert.doesNotMatch(prompt.user, /子力没有变化/);

  // 每个候选都要带自己的后续，而且每一步都写明是哪一方走。
  assert.match(prompt.user, /引擎建议：黑方 Kxe7（后续：黑方 Kxe7/);
  assert.match(prompt.user, /候选.*\n.*Nxe7.*后续：黑方 Nxe7/);
  assert.match(prompt.user, /白方可能的应手：Qxb7（后续：白方 Qxb7/);
  assert.match(prompt.user, /白方这个局面的其他候选/);
  assert.match(prompt.user, /白方 Qb3，\+4\.00/);
  assert.match(prompt.user, /a8 的车/);
  assert.match(prompt.user, /c6 的马/);
  assert.match(prompt.user, /双重攻击/);

  // 三个 FEN 局面都要在提示词里。
  assert.match(prompt.user, new RegExp(`上一步之前（白方走）：${PREV_QXE7}`));
  assert.match(prompt.user, new RegExp(`走这一步之前（黑方走）：${BEFORE_QXE7}`));
  assert.match(prompt.user, new RegExp(`现在（白方走）：${AFTER_QXE7}`));
  assert.match(prompt.user, /实际着法：黑方 Qxe7/);
});

test('a mate line suppresses the material-vs-engine conflict', () => {
  const mateSnapshot = (
    value: number,
    best: { uci: string; san: string; from: string; to: string },
  ): EngineSnapshot => ({
    score: { type: 'mate', value, text: value > 0 ? `+M${value}` : `-M${Math.abs(value)}` },
    best,
    pvSan: best ? [best.san] : [],
    alternatives: [],
    depth: 18,
  });

  const facts = buildFacts(input({
    // 子力多 3 分、但白方有杀棋：这正是旧逻辑会报“无法简单解释”的形状。
    engine: mateSnapshot(3, { uci: 'b1d2', san: 'Nd2', from: 'b1', to: 'd2' }),
    engineBefore: mateSnapshot(2, { uci: 'c6e5', san: 'Ne5', from: 'c6', to: 'e5' }),
  }));

  assert.equal(facts.conflict, null);
  assert.match(facts.engine?.swingText ?? '', /将杀|杀棋/);

  const prompt = buildExplainPrompt(facts, KNOWLEDGE, { moveVerified: true });
  assert.doesNotMatch(prompt.user, /^【证据冲突】$/m);
  assert.match(prompt.user, /首选就是杀棋，不用按兵数比较/);
  assert.doesNotMatch(prompt.user, /只差约 0\.01 个兵/);
});

test('a near-equal alternative is described as almost the same and not criticized', () => {
  const facts = buildFacts(input({
    fen: AFTER_E5,
    san: 'e5',
    engine: snapshot(345, { uci: 'd5c6', san: 'dxc6', from: 'd5', to: 'c6' }),
    engineBefore: ENGINE_BEFORE,
  }));

  assert.ok(facts.choice);
  assert.equal(facts.choice.kind, 'equal');
  assert.ok(facts.choice.gapCp !== null && facts.choice.gapCp <= 20);
  assert.match(facts.choice.note, /几乎一样/);

  assert.equal(facts.playedVerdict, 'fine');
  assert.equal(facts.shouldNotCriticize, true);
  assert.equal(facts.conflict, null);
  assert.equal(facts.engine?.playedRank, 2);

  const prompt = buildExplainPrompt(facts, KNOWLEDGE, { moveVerified: true });
  assert.match(prompt.user, /【候选判断】/);
  assert.match(prompt.user, /实际这步的排位：引擎第 2 选择/);
  assert.match(prompt.user, /实际这步不需要批评/);
  assert.match(prompt.user, /没有明确更好的/);
});

test('castling never reports the rook protecting the king', () => {
  const facts = buildFacts(input({
    fen: AFTER_OO,
    beforeFen: BEFORE_OO,
    san: 'O-O',
    ply: 19,
    color: 'w',
    engine: snapshot(18, { uci: 'b2a1', san: 'Qxa1', from: 'b2', to: 'a1' }),
    engineBefore: snapshot(
      18,
      { uci: 'e1g1', san: 'O-O', from: 'e1', to: 'g1' },
      [line(2, 'b1d2', 'Nd2', 'b1', 'd2', 11)],
    ),
  }));

  assert.ok(facts.engine?.playedIsTop);
  assert.ok(facts.line);

  // 王是护人的一方，不是被护的一方。
  assert.ok(facts.line.movedPieceProtects.some((item) => item.startsWith('g1 的白王 护着 f2 的白兵')));
  assert.ok(!facts.line.movedPieceProtects.some((item) => /护着[^\n]*王/.test(item)));

  // 黑方这 5 个吃子全都会被吃回来或亏子，一个“白吃”都不成立。
  assert.equal(facts.threats.wins.length, 0);
  assert.equal(facts.threats.mates.length, 0);

  // a1 的车确实没人保护，攻击者是 b2 的后。
  const rook = facts.loose.white.find((piece) => piece.square === 'a1');
  assert.ok(rook);
  assert.equal(rook.attackerFrom, 'b2');
  assert.equal(rook.attackerPiece, 'q');

  const prompt = buildExplainPrompt(facts, KNOWLEDGE, { moveVerified: true });
  assert.doesNotMatch(prompt.user, /护着[^\n]*白王|保护[^\n]*白王|白王[^\n]*被保护/);
  assert.match(prompt.user, /能白吃[^\n]*：没有/);
  assert.match(prompt.user, /更好的选择：没有。/);
  assert.match(prompt.user, /实际这步就是引擎首选/);
  assert.doesNotMatch(prompt.user, /更好的选择：有/);

  // 另一条路 Nd2 会让 d1 的后守住 a1；实际是首选，不许因此否定这一步。
  assert.ok(facts.contrast);
  assert.equal(facts.contrast.san, 'Nd2');
  assert.ok(facts.contrast.missed.some((change) => change.square === 'a1'));
  assert.equal(facts.contrast.kind, 'best');
  assert.match(prompt.user, /另一条路（Nd2）会改变谁的保护/);
  assert.match(prompt.user, /不要因为另一条路补了保护就否定实际这步/);
});

test('a captured attacker is not reported as extra protection', () => {
  // 伦敦实战 13...Nxe5：走之前白方 e5 的马盯着 f7，这一步把这匹马吃掉。
  // 走完之后 f7 已经没有白方攻击者，不能再报“补了保护”。
  const before = 'r6r/pQpkqpp1/2n1p3/2PpNb1p/3Pn3/P3P2P/1P3PP1/RN2KB1R b KQ - 2 13';
  const after = 'r6r/pQpkqpp1/4p3/2Ppnb1p/3Pn3/P3P2P/1P3PP1/RN2KB1R w KQ - 0 14';

  const facts = buildFacts(input({
    fen: after,
    beforeFen: before,
    san: 'Nxe5',
    ply: 26,
    color: 'b',
    engine: snapshot(-600, { uci: 'f1b5', san: 'Bb5+', from: 'f1', to: 'b5' }),
    engineBefore: snapshot(
      -50,
      { uci: 'd7e8', san: 'Ke8', from: 'd7', to: 'e8' },
      [line(2, 'd7d8', 'Kd8', 'd7', 'd8', -90)],
    ),
  }));

  const prompt = buildExplainPrompt(facts, KNOWLEDGE, { moveVerified: true });
  assert.equal(facts.protection, null);
  assert.doesNotMatch(prompt.user, /补了保护：f7 的兵/);

  // 另一条路 Kd8 走完之后 c7 仍被白后盯着，这条有意义的补保护要保留。
  assert.ok(facts.contrast?.missed.some((change) => change.square === 'c7'));
  assert.match(prompt.user, /另一条路会补上：c7 的黑兵/);
});

test('a 1+ pawn drop inside a decisive advantage is still noise, not a conflict', () => {
  const facts = buildFacts(input({
    fen: AFTER_DXC6,
    beforeFen: BEFORE_DXC6,
    san: 'dxc6',
    ply: 21,
    color: 'w',
    engine: snapshot(
      770,
      { uci: 'b7c6', san: 'bxc6', from: 'b7', to: 'c6' },
      [],
      ['bxc6', 'Qa4'],
    ),
    engineBefore: snapshot(
      890,
      { uci: 'd5c6', san: 'dxc6', from: 'd5', to: 'c6' },
      [line(2, 'd1a4', 'Qa4', 'd1', 'a4', 40)],
    ),
  }));

  // 双方都还在 +5 以上：掉 1.2 个兵也只是引擎波动，不能报“亏了”。
  assert.equal(facts.engine?.swingMeaning, 'noise');
  assert.equal(facts.playedVerdict, 'best');
  assert.equal(facts.shouldNotCriticize, true);
  assert.equal(facts.conflict, null);

  const prompt = buildExplainPrompt(facts, KNOWLEDGE, { moveVerified: true });
  assert.doesNotMatch(prompt.user, /^【证据冲突】$/m);
  assert.doesNotMatch(prompt.user, /亏了约|损失了约/);
  assert.doesNotMatch(prompt.user, /得失：/);
});

test('a losing move in a winning position is still not criticized', () => {
  const facts = buildFacts(input({
    fen: '4k3/8/8/8/6Q1/8/5PPP/4K3 b - - 1 1',
    beforeFen: '4k3/8/8/8/8/8/5PPP/3QK3 w - - 0 1',
    san: 'Qg4',
    ply: 2,
    color: 'w',
    engine: snapshot(420, { uci: 'e8e7', san: 'Ke7', from: 'e8', to: 'e7' }),
    engineBefore: snapshot(500, { uci: 'd1d4', san: 'Qd4', from: 'd1', to: 'd4' }),
  }));

  assert.equal(facts.playedVerdict, 'fine');
  assert.equal(facts.shouldNotCriticize, true);
});

test('the moved piece map lists attacks and keeps blocked captures separate', () => {
  const facts = buildFacts(input({
    engine: ENGINE_AFTER_QXA1,
    engineBefore: ENGINE_BEFORE,
  }));

  assert.ok(facts.pieceMap);
  assert.equal(facts.pieceMap.square, 'a1');
  assert.equal(facts.pieceMap.piece, 'q');
  assert.ok(facts.pieceMap.attacks.some((attack) => attack.square === 'b1' && attack.san === 'Qxb1'));
  assert.ok(facts.pieceMap.attacks.some((attack) => attack.square === 'a2' && attack.san === 'Qxa2'));
  assert.ok(facts.pieceMap.controls.some((control) => control.square === 'b2'));
  assert.equal(facts.pieceMap.blockedCaptures.some((item) => item.square === 'b1'), false);
});

test('an en passant capture is listed as an attack, not an empty square', () => {
  const fen = '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2';
  const map = pieceMapOf(fen, 'e5');

  assert.ok(map);
  assert.ok(map.attacks.some((attack) =>
    attack.square === 'd6' && attack.piece === 'p' && attack.san === 'exd6'));
  assert.equal(map.controls.some((control) => control.square === 'd6'), false);
});

test('a king cannot capture a defended pawn and the reason is recorded', () => {
  const before = '4k3/6p1/7p/8/7K/8/8/8 w - - 0 1';
  const after = '4k3/6p1/7p/7K/8/8/8/8 b - - 1 1';
  const facts = buildFacts(input({
    fen: after,
    beforeFen: before,
    san: 'Kh5',
    ply: 2,
    color: 'w',
  }));

  assert.ok(facts.pieceMap);
  const blocked = facts.pieceMap.blockedCaptures.find((item) => item.square === 'h6');
  assert.ok(blocked);
  assert.equal(blocked.byKing, true);
  assert.ok(blocked.guards.some((guard) => guard.square === 'g7'));

  const prompt = buildExplainPrompt(facts, KNOWLEDGE, { moveVerified: true });
  assert.match(prompt.user, /【这一步动过的那个子/);
  assert.match(prompt.user, /它吃不了的对方子/);
  assert.match(prompt.user, /王吃上去等于送将/);
});

test('line tactics report a pin to the king', () => {
  const fen = '4r1k1/8/8/8/4N3/8/3P4/4K3 w - - 0 1';
  const facts = buildFacts(input({
    fen,
    beforeFen: null,
    san: '',
    ply: 1,
    color: 'w',
  }));

  const pin = facts.lineTactics.find((item) => item.square === 'e4');
  assert.ok(pin);
  assert.equal(pin.attacker, 'e8');
  assert.equal(pin.behind, 'e1');
  assert.equal(pin.toKing, true);

  const prompt = buildExplainPrompt(facts, KNOWLEDGE, { moveVerified: true });
  assert.match(prompt.user, /【线关系（钉住 \/ 穿刺/);
  assert.match(prompt.user, /e4 被 .*e8.* 钉住了/);
});

test('mate reason explains why the mated side has no move', () => {
  const before = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2';
  const fen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
  const facts = buildFacts(input({
    fen,
    beforeFen: before,
    san: 'Qh4#',
    ply: 4,
    color: 'b',
    gameOver: true,
  }));

  assert.ok(facts.mateReason);
  assert.equal(facts.mateReason.mated, 'w');
  assert.equal(facts.mateReason.winner, 'b');
  assert.equal(facts.mateReason.kingSquare, 'e1');
  assert.equal(facts.mateReason.kingFlightCount, 0);
  assert.match(facts.mateReason.checkersText, /后（h4）/);

  const prompt = buildExplainPrompt(facts, KNOWLEDGE, { moveVerified: true });
  assert.match(prompt.user, /【为什么这是将杀/);
  assert.match(prompt.user, /一个合法着法都没有/);
});

// 11.dxc6：实际就是引擎首选，走前 +9.30、走后 +8.54，不能写成“亏了约 0.8 个兵”。
const BEFORE_DXC6 = '2kr1bnr/ppp1pppp/2n5/3P4/2P5/4BB2/P4PPP/qN1Q1RK1 w - - 0 11';
const AFTER_DXC6 = '2kr1bnr/ppp1pppp/2P5/8/2P5/4BB2/P4PPP/qN1Q1RK1 b - - 0 11';

test('11.dxc6 calls the small drop in a winning position noise, not a loss', () => {
  const facts = buildFacts(input({
    fen: AFTER_DXC6,
    beforeFen: BEFORE_DXC6,
    prevFen: BEFORE_QXA1,
    prevSan: 'Qxa1',
    san: 'dxc6',
    ply: 21,
    color: 'w',
    engine: snapshot(
      854,
      { uci: 'b7c6', san: 'bxc6', from: 'b7', to: 'c6' },
      [],
      ['bxc6', 'Qa4', 'Qb2', 'Bxc6'],
    ),
    engineBefore: snapshot(
      930,
      { uci: 'd5c6', san: 'dxc6', from: 'd5', to: 'c6' },
      [
        line(2, 'd1a4', 'Qa4', 'd1', 'a4', 40),
        line(3, 'g1h1', 'Kh1', 'g1', 'h1', -201),
      ],
    ),
  }));

  assert.equal(facts.engine?.swingMeaning, 'noise');
  assert.doesNotMatch(facts.engine?.swingText ?? '', /亏|损失|缩水/);
  assert.match(facts.engine?.swingText ?? '', /仍在同一档大优|引擎噪声/);

  assert.equal(facts.playedVerdict, 'best');
  assert.equal(facts.shouldNotCriticize, true);
  assert.equal(facts.engine?.playedRank, 1);
  assert.equal(facts.legalMoves, 31);
  assert.equal(facts.choice?.kind, 'only');
  assert.equal(facts.choice?.secondSan, 'Qa4');
  // Qa4 本身就是后续线里的第 [2] 手，不能再当成“另一条路”重复讲。
  assert.equal(facts.contrast, null);

  const prompt = buildExplainPrompt(facts, KNOWLEDGE, { moveVerified: true });
  // 上一步必须写明是黑方走的，模型才不会把 Qxa1 误说成白方的。
  assert.match(prompt.user, /- 上一步：黑方 Qxa1（后 b2→a1，吃掉白方车）/);
  assert.match(prompt.user, /【后续发展/);
  assert.match(prompt.user, /黑方 bxc6（兵 b7→c6）/);
  assert.match(prompt.user, /白方 Qa4（后 d1→a4）/);
  assert.match(prompt.user, /40 个合法着法（不是只能这么走）/);
  assert.match(prompt.user, /【引擎推荐的那一手在干什么：黑方 bxc6（兵 b7→c6）】/);
  assert.match(prompt.user, /救回来了：b7 的兵/);
  assert.match(prompt.user, /第 \[1\] 手是引擎给黑方的应手；黑方现在一共有 31 个合法着法（不是只能这么走）/);
  assert.match(prompt.user, /只有第 \[1\] 手是现在真的能走的/);
  assert.match(prompt.user, /第 \[1\] 手和第 \[2\] 手都是引擎挑的应手，不是唯一走法/);
  // v1 口径：首选 + 次选差一大截时，直接给“唯一撑得住”的结论。
  assert.match(prompt.user, /- 更好的选择：没有（这步的结论见下一行/);
  assert.doesNotMatch(prompt.user, /更好的选择：没有。实际这步就是引擎首选/);
  assert.match(prompt.user, /这步的结论：实际这步正是引擎的首选，而且领先次选 Qa4 很多/);
  assert.match(prompt.user, /这个局面基本只有这一条路撑得住，别的走法都要明显吃亏/);
  assert.doesNotMatch(prompt.user, /另一条路（Qa4）/);
  // 大优下的小波动不再进素材，避免模型抄成“波动可以忽略”的总结句。
  assert.doesNotMatch(prompt.user, /得失：/);
  assert.doesNotMatch(prompt.user, /引擎噪声|波动可以忽略/);
  assert.doesNotMatch(prompt.user, /亏了约 0\.8/);
  assert.doesNotMatch(prompt.user, /更好的选择：有/);
});
