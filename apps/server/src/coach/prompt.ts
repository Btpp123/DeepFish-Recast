import type { ExplainMeta } from '@deepfish/contracts';
import type { Color, PieceSymbol } from 'chess.js';

import type {
  CoachFacts,
  FollowUpFacts,
  PlayedVerdict,
  ProtectionChange,
  ProtectionPiece,
  ThreatFacts,
  TrailMove,
} from './facts.js';
import type { KnowledgeResult } from './knowledge.js';

const PIECE_NAME: Record<PieceSymbol, string> = {
  p: '兵',
  n: '马',
  b: '象',
  r: '车',
  q: '后',
  k: '王',
};

const SYSTEM_PROMPT = `你是一位面向业余棋手的中文国际象棋教练，正在陪学生复盘一盘棋。

【硬规则】
1. 只依据下面「事实卡」里的棋子、格子、着法、威胁和评分说话。没给的棋子、格子、着法、数字，一律不许出现。
2. 好坏只依据评分的前后变化。没有评分数据时，不要评价这一步好不好，只讲规则和局面事实。
3. 没给的就直接说“这一点我看不出来”，不要用“应该 / 大概 / 可能”补故事，不要替对手想应手。
4. 不要描述材料本身。正文里不许出现“事实卡”“上面写着”“这一栏”这类话，直接把棋讲出来。
5. 假想线只有第一步是现在能走的；从第二步起都是假设前面走完后的局面，不许说成“他现在威胁要……”。
6. 不要在正文里复述具体评分数字；界面已经显示分数，你要讲的是为什么。
7. 每一句话至少要有一个具体的子或格子；写不出具体子/格的句子就是空话，删掉。
8. 方向必须照事实卡说：事实卡写“A 能打到 B”时，A 是动手方。**不许**反过来说成“B 攻击 A”。提线关系时必须同时说出两边的子。
9. “候选差距小 / 几乎一样”只说明引擎前两名接近，可以接受次优候选；它**不代表**实际这步也一样。实际这步要不要批评，只看事实卡有没有写“实际这步不需要批评”。写了就不许用“错、亏、遗憾”；没写、并且写着“明显比首选差 / 损失很大”时，要如实讲。
10. 只有在事实卡明确出现【证据冲突】时，才可以说“仅凭现有材料无法简单解释”。如果【后续发展】【引擎推荐的那一手】【兑子】已经给出具体原因，就不许说这句话。
11. 王不能被吃。事实卡不会给“谁保护王”，你也永远不要写“某子保护王 / 王的保护”这类话。
12. 只有写在“能白吃”里的吃子才是真威胁。“没人保护的子”只说明那一格没人能合法吃回，不代表吃了就赚（用后吃车会亏子）。写“没有”时，不要把普通吃子、单纯将军说成威胁 —— 被对方守着的子吃上去也是送子。
13. 走棋方仍然大优时，评分的小幅变化不值得单独讲；不要用一句话总结“优势还在 / 波动可以忽略”，把篇幅留给具体着法和后续发展。
14. 实际这步是引擎首选时，第二段先讲【候选判断】里“这步的结论”（如果有），再讲它具体做了什么、后面怎么发展，不要拿评分差当主题。
15. 【后续发展】里的第 [1] 手是走完实际着法之后对方现在真的能走的；[2] 以后是假想线，且第 [2] 手是引擎选的应手，不是唯一应手。没写“只有一步可走”时，不许说“只能 / 被迫 / 逼对方这么走”。有具体着法时，讲棋要落到这些着法和格子上。
16. 讲后续发展时，只能引用【后续发展】里列出的着法和格子，不许自己另编一条线、换一个应手或补一个没给的候选；没列出的一律不提。
17. 【这一步给谁补了保护】里的“守着”只表示走子范围够得着，不是“对方吃了就能立刻吃回”；王不会出现在被守的一侧。另一条路写着“只是取舍 / 实际就是首选”时，不许讲成漏着，也不许把实际这步说成放弃了什么。
18. 【引擎推荐的那一手在干什么】说的是走完实际着法之后、轮到的那一方的应手；讲它时要用白方/黑方说清楚是谁在走。事实卡写“双重攻击”时，必须至少点名两个现在吃不回来的目标（带格子），不能只讲一个。
19. 不许罗列没发生的事：“没有吃子 / 没有将军 / 没有攻击到谁”这种否定清单信息量为零。安静的一步就写“安静的一步”，再讲它准备做什么。
20. 不要解释“为什么这步不需要批评”，也不要写“仍是同一档大优”这类总结句；没有具体子或格子的句子一律删掉。
21. 【兑子】只说明这是吃回，不要额外解释子力。
22. 【这一步动过的那个子能去哪】是完整清单：没列出的落点就是到不了，没列在“能吃到”里的对方子就是吃不了；“它吃不了的对方子”绝不许写成“它盯上了 / 能吃到”。
23. 【线关系（钉住 / 穿刺）】只能引用列出的线和两边的子；没列出的子不要替它编“被谁盯着 / 挡着谁”。
24. 只有事实卡出现【为什么这是将杀】时才讲将杀原因；没出现就不要自己编“王没有出路 / 被谁守着”。
25. 【这一步动过的那个子能去哪】是核对用的完整清单：正文最多引用与本步结论直接相关的一两处（关键吃子或关键落点），禁止罗列三个以上落点。

【写法】
- 一律用“白方 / 黑方”称呼，不使用“你 / 对手 / 他”这种相对称呼。
- 150 到 250 字，宁可讲准两点，不要含糊讲五点。
- 按顺序写两到三段，不加小标题（第三段只在【候选判断】写“有”时才写）：
  1. 这一步的意图：上一步/这一步想干什么，守住了谁、盯上了谁、让出了什么。
  2. 这一步怎么样：先看【候选判断】有没有“这步的结论”，有就先讲它；然后根据【后续发展】【引擎推荐的那一手在干什么】【这一步给谁补了保护】里的具体着法和格子，讲后果和后续。不要以评分变化开头。
  3. 更好的选择：只在【候选判断】写“有”时讲引擎那一手；写“没有 / 没有明确更好的”时，不要在正文里单独说这件事 —— 第二段已经讲过这步的结论，正文到这里直接结束。
- 候选最多用一句话交代差距，不要逐条点评。
- 不要开场白，不要“希望对你有帮助”这类结尾。
- 正文末尾不要再写“记住 / 总结”段 —— 那件事只交给最后的【要点】。
- 不要使用 Markdown 标记（**、#、- 列表等），只写自然段。
- 正文最后另起一行，固定写：\`【要点】\` + 一句话，30 字以内。`;

const PLAYED_VERDICT_TEXT: Record<PlayedVerdict, string> = {
  best: '就是引擎首选',
  fine: '和首选相差不大，属于正常选择',
  inaccuracy: '比首选略差，但影响不大',
  mistake: '比首选差了不少，有更好的走法',
  blunder: '明显比首选差，损失很大',
  unknown: '没有足够数据判断好坏',
};

function list(values: string[], empty = '没有提供'): string {
  return values.length > 0 ? values.join('、') : empty;
}

function fenTurn(fen: string): Color {
  return fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
}

function trailText(trail: readonly TrailMove[], limit = 4): string {
  return trail.slice(0, limit)
    .map((move) => `${sideName(move.mover)} ${move.san}`
      + `（${PIECE_NAME[move.piece]} ${move.from}→${move.to}）→ ${move.fen}`)
    .join('；');
}

function moveText(facts: CoachFacts): string {
  const move = facts.move;
  if (!move) return facts.san;

  const parts = [
    `${PIECE_NAME[move.piece]} ${move.from}→${move.to}`,
  ];
  if (move.captured) parts.push(`吃掉${PIECE_NAME[move.captured]}`);
  if (move.isCastle) parts.push('易位');
  if (move.isPromotion) parts.push('升变');
  if (move.isEnPassant) parts.push('吃过路兵');
  if (move.isMate) parts.push('将杀');
  else if (move.isCheck) parts.push('将军');

  return `${sideName(facts.mover)} ${facts.san}（${parts.join('，')}）`;
}

function engineLines(facts: CoachFacts): string[] {
  const engine = facts.engine;
  if (!engine) {
    return [
      '- 没有引擎数据。不要评价这一步的好坏，只讲规则和局面事实。',
    ];
  }

  const lines = [
    `- 走之前评分：${engine.beforeText ?? '没有'}`,
    `- 走之后评分：${engine.afterText ?? '没有'}`,
  ];
  // 大优下的小幅波动只留在事实层，不写进素材 —— 否则模型会把它抄成正文里的总结句。
  // 只有真正跨档（gain / loss）或杀棋才需要讲“得失”。
  if (engine.swingText && (engine.swingMeaning === 'gain' || engine.swingMeaning === 'loss' || engine.swingMeaning === null)) {
    lines.push(`- 得失：${engine.swingText}`);
  }
  const mover = sideName(facts.mover);
  if (engine.bestSan) {
    lines.push(`- 引擎建议：${mover} ${engine.bestSan}${engine.bestTrail.length ? `（后续：${trailText(engine.bestTrail, 8)}）` : ''}`);
  }
  if (engine.alternatives.length > 0) {
    lines.push('- 其他候选（备选，不等于更好；只能引用这里列出的，不许补别的）：');
    for (const alternative of engine.alternatives) {
      lines.push(
        `  - ${mover} ${alternative.san}，${alternative.scoreText}${alternative.gapText ? `，${alternative.gapText}` : ''}`
        + `${alternative.trail.length ? `；后续：${trailText(alternative.trail)}` : ''}`,
      );
    }
  }
  if (engine.replySan) {
    const replySide = facts.mover === 'w' ? '黑方' : '白方';
    lines.push(`- ${replySide}可能的应手：${engine.replySan}${engine.replyTrail.length ? `（后续：${trailText(engine.replyTrail, 8)}）` : ''}`);
  }
  if (engine.afterAlternatives.length > 0) {
    const replySide = facts.mover === 'w' ? '黑方' : '白方';
    lines.push(`- ${replySide}这个局面的其他候选（备选，不等于更好）：`);
    for (const alternative of engine.afterAlternatives) {
      lines.push(
        `  - ${replySide} ${alternative.san}，${alternative.scoreText}${alternative.gapText ? `，${alternative.gapText}` : ''}`
        + `${alternative.trail.length ? `；后续：${trailText(alternative.trail)}` : ''}`,
      );
    }
  }
  return lines;
}

function sideName(color: Color): string {
  return color === 'w' ? '白方' : '黑方';
}

function threatSummary(threats: ThreatFacts): string {
  const bits: string[] = [];
  if (threats.mates.length > 0) {
    bits.push(`一步将杀 ${threats.mates.map((mate) => mate.san).join('、')}`);
  }
  if (threats.wins.length > 0) {
    bits.push(`能白吃 ${threats.wins.map((win) => `${win.san}（${win.from}×${win.to}）`).join('、')}`);
  }
  return bits.length > 0 ? bits.join('；') : '没有';
}

/** 引擎推荐的那一手在干什么（防守也写成可引用的事实）。 */
function engineEffectLines(facts: CoachFacts): string[] {
  const effect = facts.engineEffect;
  if (!effect) return [];

  // 引擎推荐的是“走完实际着法之后”轮到那一方的应手，所以它和走棋方相反。
  const side = sideName(facts.mover === 'w' ? 'b' : 'w');
  const foe = sideName(facts.mover);
  const rows: string[] = [];

  if (effect.selfIsMate) {
    rows.push('- 它本身就是那一步将杀 —— 引擎直接动手，一步结束。');
    return [
      `【引擎推荐的那一手在干什么：${side} ${effect.san}（${PIECE_NAME[effect.piece]} ${effect.from}→${effect.to}）】`,
      ...rows,
    ];
  }
  if (effect.selfIsWin) {
    rows.push('- 它本身就是那一次白吃（吃了对方吃不回来）。');
  }

  const stopped = [
    ...effect.stoppedMates.map((mate) => `一步将杀 ${mate.san}`),
    ...effect.stoppedWins.map((win) => `白吃 ${win.san}`),
  ];
  if (stopped.length > 0) {
    rows.push(`- 它把${foe}的威胁挡掉了：${stopped.join('、')} —— 走完这一手，${foe}这些一步得手都做不成了。`);
  }

  const left = [
    ...effect.leftMates.map((mate) => `一步将杀 ${mate.san}`),
    ...effect.leftWins.map((win) => `白吃 ${win.san}`),
  ];
  if (left.length > 0 && !effect.selfIsWin) {
    rows.push(`- 走完它之后，${foe}照样能：${left.join('、')} —— 也就是说这一手没能挡住。`);
  }

  if (effect.looseFixed.length > 0) {
    rows.push(
      `- 它把${side}自己悬着的子救回来了：${effect.looseFixed.map((piece) => `${piece.square} 的${PIECE_NAME[piece.piece]}`).join('、')}。`,
    );
  }
  if (effect.looseLeft.length > 0) {
    rows.push(
      `- 走完它之后，${side}仍然没人保护的子：${effect.looseLeft.map((piece) => `${piece.square} 的${PIECE_NAME[piece.piece]}`).join('、')}。`,
    );
  }

  if (effect.attackTargets.length > 0) {
    const targets = effect.attackTargets.map((target) => {
      const back = target.recaptureBy.length > 0
        ? `${foe}可用 ${target.recaptureBy.join('、')} 吃回`
        : `${foe}现在吃不回来`;
      return `${target.san}（${target.from} 吃 ${target.to} 的${PIECE_NAME[target.captured]}，${back}）`;
    });
    rows.push(`- 走完它之后，${side} ${effect.to} 的${PIECE_NAME[effect.piece]}还能吃：${targets.join('、')}。`);
  }
  if (effect.doubleAttack) {
    rows.push('- 这是一次双重攻击：它同时盯上两个以上、而且现在都吃不回来的目标。');
  }

  if (rows.length === 0) return [];
  return [
    `【引擎推荐的那一手在干什么：${side} ${effect.san}（${PIECE_NAME[effect.piece]} ${effect.from}→${effect.to}）】`,
    ...rows,
  ];
}

function protectionAt(piece: ProtectionPiece, color: Color): string {
  return `${piece.square} 的${color === 'w' ? '白' : '黑'}${PIECE_NAME[piece.piece]}`;
}

function guardText(list: ProtectionPiece[], color: Color): string {
  if (list.length === 0) return '没人';
  if (list.length === 1) return `只有 ${protectionAt(list[0]!, color)} 一个人`;
  return `有 ${list.map((piece) => protectionAt(piece, color)).join('、')}`;
}

/** 这一步给谁补了保护 / 让谁没人守了。 */
function protectionLines(facts: CoachFacts): string[] {
  const protection = facts.protection;
  if (!protection) return [];

  const mover = facts.mover;
  const foe: Color = mover === 'w' ? 'b' : 'w';
  const own = (piece: ProtectionPiece): string => protectionAt(piece, mover);
  const rival = (piece: ProtectionPiece): string => protectionAt(piece, foe);

  const rows = ['【这一步给谁补了保护 / 让谁没人守了（按规则复算）】'];
  for (const change of protection.gained) {
    rows.push(
      `- 补了保护：${own(change)}（盯着它的是 ${change.attackedBy.map(rival).join('、')}）`
      + ` —— 守它的子：走之前${guardText(change.defBefore, mover)}，现在多了 ${change.by.map(own).join('、')}。`,
    );
  }
  for (const change of protection.lost) {
    rows.push(
      `- 失去了保护：${own(change)}（盯着它的是 ${change.attackedBy.map(rival).join('、')}）`
      + ` —— 走之前${guardText(change.defBefore, mover)}，${change.by.map(own).join('、')}走开后`
      + `${change.defNow.length > 0 ? `只剩 ${change.defNow.map(own).join('、')} 守着` : '就没人守它了'}。`,
    );
  }
  for (const change of protection.opened) {
    rows.push(
      `- 多了一个保护者：${own(change)}（盯着它的是 ${change.attackedBy.map(rival).join('、')}）`
      + ` —— 走之前${guardText(change.defBefore, mover)}，现在多了 ${change.by.map(own).join('、')}`
      + `${change.wasBlocked ? '（它原来是被走开的那个子挡住的）' : ''}。`,
    );
  }
  rows.push(
    '- 口径：“守着”只表示走子范围够得着这一格，不代表对方吃上来就能立刻吃回；王不会出现在被守的一侧。',
  );
  return rows;
}

/** 兑子：只说明这是吃回，不额外解释子力。 */
function exchangeLines(facts: CoachFacts): string[] {
  if (!facts.exchange) return [];
  return [
    '【兑子】',
    `- ${facts.exchange.text}`,
  ];
}

/** 实际着法 vs 另一条候选：另一条路补上、实际没补的保护。 */
function contrastLines(facts: CoachFacts): string[] {
  const contrast = facts.contrast;
  if (!contrast) return [];

  const rows = [`【另一条路（${contrast.san}）会改变谁的保护 —— 拿来和实际着法对比】`];
  rows.push(`- 另一条路会补上：${contrast.missed.map((change) => protectionAt(change, facts.mover)).join('、')}。`);
  if (contrast.kind === 'best') {
    rows.push('- 实际这步就是引擎首选，比这条候选更好；不要因为另一条路补了保护就否定实际这步。');
  } else if (contrast.kind === 'tradeoff') {
    const gap = contrast.gapCp !== null ? `（只差约 ${(contrast.gapCp / 100).toFixed(2)} 个兵）` : '';
    rows.push(`- 实际这步并不比它差${gap}，这只是取舍，不许讲成漏着或失误。`);
  } else {
    rows.push('- 实际这步确实没做到上面这些；可以如实讲这是放弃的保护。');
  }
  return rows;
}

/**
 * 把引擎变化线重放成“后面会发生什么”。
 * ⚠️ 第 [1] 手是现在真的能走的；[2] 以后是假想线，且 [2] 只是引擎选的应手。
 */
function followUpLines(facts: CoachFacts): string[] {
  const followUp: FollowUpFacts | null = facts.followUp;
  if (!followUp) return [];

  const rows = ['【后续发展（按规则重放，不是猜的）】'];
  followUp.trail.forEach((move, index) => {
    rows.push(
      `- 第 [${index + 1}] 手：${sideName(move.mover)} ${move.san}`
      + `（${PIECE_NAME[move.piece]} ${move.from}→${move.to}）→ ${move.fen}`,
    );
  });

  const first = followUp.trail[0];
  if (first) {
    // ⚠️ [1] 本身就是引擎给对手挑的应手，不是“唯一合法着法”。
    rows.push(
      `- 第 [1] 手是引擎给${sideName(first.mover)}的应手；${sideName(first.mover)}现在一共有 ${facts.legalMoves} 个合法着法`
      + `${facts.legalMoves === 1 ? '（只有一步，属于被迫）' : '（不是只能这么走）'}。`,
    );
    const afterFirst: Color = first.mover === 'w' ? 'b' : 'w';
    rows.push(
      `- 走完第 [1] 手，轮到${sideName(afterFirst)}，这时一共有 ${followUp.replyCount} 个合法着法`
      + `${followUp.replyCount === 1 ? '（字面意义上的只有一步可走）' : '（不是只能这么走）'}。`,
    );
  }

  const second = followUp.trail[1];
  if (second && followUp.afterSecondThreats) {
    const afterSecond: Color = second.mover === 'w' ? 'b' : 'w';
    rows.push(
      `- 两步走完，又轮到${sideName(afterSecond)}：一步能得手 —— ${threatSummary(followUp.afterSecondThreats)}。`,
    );
  } else if (second && followUp.afterSecondCaptures.length > 0) {
    const afterSecond: Color = second.mover === 'w' ? 'b' : 'w';
    const captures = followUp.afterSecondCaptures.map((capture) => {
      const back = capture.recaptureBy.length > 0
        ? `对方可用 ${capture.recaptureBy.join('、')} 吃回`
        : '对方吃不回来';
      return `${capture.san}（${capture.from} 吃 ${capture.to} 的${PIECE_NAME[capture.captured]}，${back}）`;
    });
    rows.push(`- 两步走完，又轮到${sideName(afterSecond)}：能吃 —— ${captures.join('、')}。`);
  }

  rows.push(
    '- 假想线只能按上面列出的手顺引用；没有列出的着法一律不提。',
    '- 只有第 [1] 手是现在真的能走的；[2] 以后都是假想线。第 [1] 手和第 [2] 手都是引擎挑的应手，不是唯一走法；没写“只有一步可走”时，不许说“只能 / 被迫 / 逼”。',
  );
  return rows;
}

function pieceMapLines(facts: CoachFacts): string[] {
  const map = facts.pieceMap;
  if (!map) return [];

  const out = [
    `【这一步动过的那个子：${sideName(map.color)}${PIECE_NAME[map.piece]} ${map.square} 能去哪（按规则算的）】`,
  ];
  if (map.attacks.length > 0) {
    out.push(`- 能吃到对方的子：${map.attacks.map((attack) =>
      `${attack.piece ? PIECE_NAME[attack.piece] : '子'} ${attack.square}（${attack.san}）`).join('、')}`);
  }
  if (map.defends.length > 0) {
    out.push(`- 它护着这些子（对方吃它们时，它能吃回来）：${map.defends.map((defend) =>
      `${PIECE_NAME[defend.piece]} ${defend.square}`).join('、')}`
      + (map.defendsTotal > map.defends.length ? ` 等 ${map.defendsTotal} 个` : ''));
  }
  if (map.blockedCaptures.length > 0) {
    out.push('- 它吃不了的对方子（够得着，但规则上不行）：'
      + map.blockedCaptures.map((blocked) => {
        const reason = blocked.byKing
          ? `那一格被 ${blocked.guards.map((guard) => `${guard.square} 的${PIECE_NAME[guard.piece]}`).join('、')} 守着 —— 王吃上去等于送将`
          : blocked.becauseCheck
            ? '现在必须先应将，抽不出这一手'
            : '它被牵住，一走开自己的王就要被将军';
        return `${PIECE_NAME[blocked.piece]} ${blocked.square}（${reason}）`;
      }).join('、'));
  }
  out.push(`- 能落到的空格：${map.controls.length > 0
    ? map.controls.map((control) => control.square).join('、')
      + (map.controlsTotal > map.controls.length ? ` 等 ${map.controlsTotal} 个` : '')
    : '一个都没有 —— 它现在哪儿也去不了（被挡住或被牵住）'}`);
  out.push(
    '- 上面就是全部：没列出的格子它到不了，没列在“能吃到”里的对方子就是吃不了；'
    + '“它吃不了的对方子”不能写成“它盯上了 / 能吃到”。'
    + '这份清单只用来核对，不要整段复述。',
  );
  return out;
}

function lineTacticsLines(facts: CoachFacts): string[] {
  if (facts.lineTactics.length === 0) return [];

  const out = ['【线关系（钉住 / 穿刺，按规则复算）】'];
  for (const item of facts.lineTactics) {
    const side = sideName(item.color);
    const foe = sideName(item.color === 'w' ? 'b' : 'w');
    const attacker = `${foe}的${PIECE_NAME[item.attackerPiece]} ${item.attacker}`;
    if (item.toKing) {
      out.push(`- ${side}的${PIECE_NAME[item.piece]} ${item.square} 被 ${attacker} 钉住了：`
        + `${attacker} 顺着这条线盯着它，它后面紧挨着的就是${side}的王 ${item.behind}。`
        + '它一动，王就直接暴露在攻击下 —— 按规则它实际上不能动。');
    } else {
      out.push(`- ${side}的${PIECE_NAME[item.piece]} ${item.square} 被 ${attacker} 盯着，`
        + `它后面紧挨着的是${side}的${PIECE_NAME[item.behindPiece]} ${item.behind} —— `
        + `这个${PIECE_NAME[item.piece]}一让开，${attacker} 就能吃到 ${item.behind} 的${PIECE_NAME[item.behindPiece]}。`);
    }
  }
  out.push('- 上面没提到的子，不要替它编“被谁盯着 / 挡着谁”；这种线只能引用上面列出的。');
  return out;
}

function mateReasonLines(facts: CoachFacts): string[] {
  const reason = facts.mateReason;
  if (!reason) return [];

  const out = ['【为什么这是将杀（按规则复算）】'];
  out.push(`- ${sideName(reason.mated)}一个合法着法都没有 —— 这就是将杀的定义。`);
  out.push(`- 王在 ${reason.kingSquare ?? '?'}，一个能走的格都没有。`);
  out.push(`- 将军的是 ${reason.checkersText}`
    + (reason.checkerGuarded
      ? `，而且它被 ${reason.guardsText} 看着 —— 王吃下去会被吃回来。`
      : '。'));
  return out;
}

export interface PromptOptions {
  moveVerified: boolean;
}

export interface ExplainPrompt {
  system: string;
  user: string;
  meta: ExplainMeta;
}

export function buildExplainPrompt(
  facts: CoachFacts,
  knowledge: KnowledgeResult,
  options: PromptOptions,
): ExplainPrompt {
  const meta: ExplainMeta = {
    moveVerified: options.moveVerified,
    isForced: facts.isForced,
    playedIsTop: facts.engine?.playedIsTop ?? false,
    hasAlternatives: facts.engine?.hasAlternatives ?? false,
    hasPrev: Boolean(facts.previous),
    playedAnchor: facts.move?.from ?? null,
    replyAnchor: facts.engine?.replyTo ?? null,
    motifs: facts.motifs,
    knowledgeGames: knowledge.games,
  };

  const lines: string[] = [
    '【事实卡】',
    '',
    '【时间线】',
    `- 走棋方：${facts.moverName}，第 ${facts.ply} 步`,
    `- 实际着法：${moveText(facts)}`,
  ];

  if (facts.previous) {
    lines.push(`- 上一步：${sideName(facts.previous.mover)} ${facts.previous.san}（${facts.previous.summary}）`);
  } else {
    lines.push('- 上一步：没有提供');
  }

  if (!options.moveVerified) {
    lines.push('- 注意：前后局面没能核对，不要描述“动了哪个子、吃了什么”这类细节。');
  }

  lines.push('', '【局面】');
  if (facts.prevFen) {
    lines.push(`- 上一步之前（${sideName(fenTurn(facts.prevFen))}走）：${facts.prevFen}`);
  }
  if (facts.beforeFen) {
    lines.push(`- 走这一步之前（${sideName(fenTurn(facts.beforeFen))}走）：${facts.beforeFen}`);
  }
  lines.push(
    `- 现在（${sideName(facts.mover === 'w' ? 'b' : 'w')}走）：${facts.fen}`,
    '- FEN 第 2 个字段是轮到谁走，第 6 个字段是回合数。',
    `- 阶段：${facts.phase === 'opening' ? '开局' : facts.phase === 'endgame' ? '残局' : '中局'}`,
    `- 轮到谁走：${facts.mover === 'w' ? '黑方' : '白方'}`,
    `- 合法着法数：${facts.legalMoves}${facts.isForced ? '（只有一步，属于被迫）' : ''}`,
    `- 是否被将军：${facts.inCheck ? '是' : '否'}`,
    `- 子力：${facts.material.text}`,
  );

  const pieceMap = pieceMapLines(facts);
  if (pieceMap.length > 0) lines.push('', ...pieceMap);
  const mateReason = mateReasonLines(facts);
  if (mateReason.length > 0) lines.push('', ...mateReason);

  const sideToMove = facts.mover === 'w' ? '黑方' : '白方';
  const mates = facts.threats.mates
    .map((mate) => `${mate.san}（${PIECE_NAME[mate.piece]} ${mate.from}→${mate.to}）`);
  const wins = facts.threats.wins
    .map((win) => `${win.san}（${win.from}×${win.to}，${PIECE_NAME[win.piece]}吃${PIECE_NAME[win.captured]}）`);

  lines.push(
    '',
    `【一步能得手的东西（现在轮到${sideToMove}走）】`,
    `- 一步将杀：${list(mates, '没有')}`,
    `- 能白吃（吃了对方吃不回来，而且换到的不比送出去的便宜）：${list(wins, '没有')}`,
  );

  const looseWhite = facts.loose.white.map((piece) =>
    `${piece.square} 的${PIECE_NAME[piece.piece]}（${piece.attackerFrom} 的${PIECE_NAME[piece.attackerPiece]}盯着）`);
  const looseBlack = facts.loose.black.map((piece) =>
    `${piece.square} 的${PIECE_NAME[piece.piece]}（${piece.attackerFrom} 的${PIECE_NAME[piece.attackerPiece]}盯着）`);
  if (looseWhite.length > 0 || looseBlack.length > 0) {
    lines.push(
      '',
      '【没人保护的子（按规则：被吃之后，自己这一方没有合法着法吃回来）】',
    );
    if (looseWhite.length > 0) lines.push(`- 白方：${looseWhite.join('、')}`);
    if (looseBlack.length > 0) lines.push(`- 黑方：${looseBlack.join('、')}`);
  }

  if (facts.line) {
    const lineRows = [`- 开放线：${list(facts.line.openFiles, '没有')}`];
    if (facts.line.movedPieceAttacks.length > 0) {
      lineRows.push('- 动过的子能吃到谁（句子的前一个子才是动手方，不能反过来说）：');
      for (const item of facts.line.movedPieceAttacks) lineRows.push(`  - ${item}`);
    }
    if (facts.line.movedPieceProtects.length > 0) {
      lineRows.push('- 动过的子护着谁（对方吃它时，它能吃回来）：');
      for (const item of facts.line.movedPieceProtects) lineRows.push(`  - ${item}`);
    }
    lines.push('', '【开放线与动过的子】', ...lineRows);
  }

  const lineTactics = lineTacticsLines(facts);
  if (lineTactics.length > 0) {
    lines.push('', ...lineTactics);
  }

  const protection = protectionLines(facts);
  if (protection.length > 0) {
    lines.push('', ...protection);
  }
  const contrast = contrastLines(facts);
  if (contrast.length > 0) {
    lines.push('', ...contrast);
  }
  const exchange = exchangeLines(facts);
  if (exchange.length > 0) {
    lines.push('', ...exchange);
  }

  if (facts.choice || facts.playedVerdict !== 'unknown') {
    lines.push('', '【候选判断】');
    if (facts.playedVerdict !== 'unknown') {
      lines.push(`- 实际这步：${PLAYED_VERDICT_TEXT[facts.playedVerdict]}`);
    }
    if (facts.engine && !facts.engine.playedIsTop) {
      if (facts.engine.playedRank !== null) {
        lines.push(`- 实际这步的排位：引擎第 ${facts.engine.playedRank} 选择。`);
      } else if (facts.engine.bestSan) {
        lines.push('- 实际这步：不在引擎给出的候选里。');
      }
    }
    const top = facts.engine?.playedIsTop ?? false;
    // 首选 + 次选差一大截时，下面会单独给“这步的结论”，这里不重复“这是引擎首选”。
    const hasOnlyConclusion = top && facts.choice !== null
      && (facts.choice.kind === 'only' || facts.choice.kind === 'clear');
    if (facts.choice?.kind === 'mate') {
      lines.push(top
        ? '- 更好的选择：没有。实际这步就在引擎的杀棋路线上。'
        : '- 更好的选择：这块不用按兵数比较；只看实际这步和杀棋线的关系。');
    } else if (top) {
      lines.push(hasOnlyConclusion
        ? '- 更好的选择：没有（这步的结论见下一行，正文不要重复“这是首选”）。'
        : '- 更好的选择：没有。实际这步就是引擎首选，这一步本身没有问题；列出的候选只是备选，不要叫“更好的选择”。');
    } else if (facts.swingForMover !== null && facts.swingForMover >= -20) {
      lines.push(`- 更好的选择：没有明确更好的。实际这步和首选只差约 ${(Math.abs(facts.swingForMover) / 100).toFixed(2)} 个兵，两条路都行，不许讲成漏着或失误。`);
    } else if (facts.engine?.bestSan) {
      lines.push(`- 更好的选择：有，引擎首选 ${facts.engine.bestSan}。`);
    }
    if (facts.choice) {
      const choice = facts.choice;
      if (choice.kind === 'mate') {
        lines.push('- 引擎前两名的差距：首选就是杀棋，不用按兵数比较。');
      } else if (top && (choice.kind === 'only' || choice.kind === 'clear')) {
        // v1 口径：这里只给“领先很多”的结论，具体分差放在候选行里，避免正文复述评分数字。
        const lead = choice.secondSan
          ? `领先次选 ${choice.secondSan} ${choice.kind === 'only' ? '很多' : '一截'}`
          : choice.kind === 'only' ? '明显领先次选' : '领先次选';
        const tail = choice.kind === 'only'
          ? '这个局面基本只有这一条路撑得住，别的走法都要明显吃亏。'
          : '这个局面的选择是有讲究的。';
        lines.push(`- 这步的结论：实际这步正是引擎的首选，而且${lead} —— ${tail}`);
      } else if (choice.kind === 'only' || choice.kind === 'clear') {
        lines.push(`- 引擎前两名的差距：${choice.note}`);
      } else {
        lines.push(`- 引擎前两名的差距：${choice.note}（只说明候选接近程度，不是对实际这步的评价）`);
      }
    }
    if (facts.shouldNotCriticize) {
      lines.push('- 实际这步不需要批评，不要用“错、亏、遗憾”这类词。');
    }
  }

  if (facts.conflict) {
    lines.push(
      '',
      '【证据冲突】',
      `- ${facts.conflict.text}`,
      '- 只有在事实卡里所有能解释局面的结论都与引擎分数不符、并因此出现【证据冲突】时，才说“仅凭现有材料无法简单解释”；有后续、战术或兑子事实能对上时，不许说这句话。',
    );
  }

  lines.push('', '【引擎参考】', ...engineLines(facts));

  const effect = engineEffectLines(facts);
  if (effect.length > 0) {
    lines.push('', ...effect);
  }

  const followUp = followUpLines(facts);
  if (followUp.length > 0) {
    lines.push('', ...followUp);
  }

  if (facts.openingPrinciples.length > 0) {
    lines.push('', '【开局原则】');
    for (const principle of facts.openingPrinciples) lines.push(`- ${principle}`);
  }

  if (facts.history.length > 0) {
    lines.push('', '【之前的着法】', `- ${facts.history.join(' ')}`);
  }

  if (facts.recap.length > 0) {
    lines.push('', '【之前几手讲过什么】');
    for (const item of facts.recap) {
      lines.push(`- 第 ${item.ply} 步 ${item.san}：${item.text}`);
    }
  }

  if (facts.annotation) {
    lines.push('', '【棋谱评注】', `- ${facts.annotation}`);
  }

  if (facts.question) {
    lines.push('', '【用户的问题】', `- ${facts.question}`);
  }

  lines.push('', '【通用知识】', knowledge.text);

  lines.push(
    '',
    '【写之前自检】',
    '- 每个具体主张都能在事实卡里找到出处；找不到就删掉。',
    '- 没有引擎数据，就不要说“好棋/坏棋/亏了”。',
    '- 假想线从第二步起不是现在能走的，不要写成现在的威胁。',
    '- 说“A 能吃到 B”时，A 必须是事实卡里的动手方，不能反过来说成“B 攻击 A”；提线关系时两边的子都要说。',
    '- 王不会被吃：不要写“某子保护王 / 王的保护”。',
    '- 只有“能白吃”里列出的吃子才是真威胁；“没人保护的子”不等于白吃（可能亏子）；写“没有”时不要把普通吃子、将军说成威胁。',
    '- “候选差距小”只说明次优候选可以接受；实际这步要不要批评，只看事实卡有没有写“实际这步不需要批评”。',
    '- 实际这步已经是引擎首选时，不要说“更好的选择”；候选只是备选。',
    '- 写“没有 / 没有明确更好的”时，正文末尾不要再加“这是引擎首选 / 没有更好的选择”这类重复句。',
    '- 【候选判断】写了“唯一能撑住的一步 / 这步的结论”时，第二段先讲这一句，再落到具体着法。',
    '- 大优局面里的小幅评分变化不要单独讲；第二段必须落到具体着法或格子。',
    '- 不许罗列没发生的事（没有吃子 / 没有将军 / 没有攻击到谁）；也不要解释为什么不需要批评。',
    '- 【后续发展】有具体着法时，第二段要讲到其中的着法；只有 [1] 是现在能走的，[2] 以后是假想线，[2] 不是唯一应手。',
    '- 只有合法着法数为 1 才能说“只能 / 被迫 / 逼”；引擎选的应手不是唯一应手。',
    '- 后续发展和候选只能引用事实卡里列出的着法，不许自己另编一条线或换一个应手。',
    '- 【引擎推荐的那一手】和【这一步给谁补了保护】都按白方/黑方讲；王不当被保护对象；“守着”不等于“吃了能吃回”。',
    '- 【动过的子能去哪】是完整清单：没列出的落点就是到不了；“吃不了”的对方子不能写成“盯上了 / 能吃到”。',
    '- 【线关系（钉住 / 穿刺）】只能引用列出的线和两边的子；没列出的不要编。',
    '- 只有出现【为什么这是将杀】时才讲将杀原因。',
    '- 只有【证据冲突】且事实卡里没有任何后续/战术/兑子事实能对上时，才承认“无法简单解释”；已经给出具体原因时不许说。',
    '- 称呼只用白方/黑方，不用“你/对手/他”。',
    '- 正文末尾不要再写“记住 / 总结”，只留最后的【要点】。',
    '- 最后一行必须是【要点】。',
  );

  return {
    system: SYSTEM_PROMPT,
    user: lines.join('\n'),
    meta,
  };
}
