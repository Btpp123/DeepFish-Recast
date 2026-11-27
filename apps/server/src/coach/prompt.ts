import type { ExplainMeta } from '@deepfish/contracts';
import type { PieceSymbol } from 'chess.js';

import type { CoachFacts } from './facts.js';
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
7. 尽量让每句话都有具体的子或格子；写不出具体子/格的空话删掉。

【写法】
- 用第二人称“你”称呼走棋方。
- 150 到 250 字，宁可讲准两点，不要含糊讲五点。
- 按顺序写四段，但不加小标题：
  1. 这一步的意图：上一步/这一步想干什么，守住了谁、盯上了谁、让出了什么。
  2. 这一步怎么样：根据评分变化和局面事实，讲后果和代价。
  3. 更好的选择：只有事实卡给了引擎建议或候选时才讲；没给就说看不出来。
  4. 记住什么：一句具体的、下次能用的经验。
- 不要开场白，不要“希望对你有帮助”这类结尾。
- 不要使用 Markdown 标记（**、#、- 列表等），只写自然段。
- 正文最后另起一行，固定写：\`【要点】\` + 一句话，30 字以内。`;

function list(values: string[], empty = '没有提供'): string {
  return values.length > 0 ? values.join('、') : empty;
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

  return `${facts.san}（${parts.join('，')}）`;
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
  if (engine.swingText) lines.push(`- 得失：${engine.swingText}`);
  if (engine.bestSan) {
    lines.push(`- 引擎建议：${engine.bestSan}${engine.bestLine.length ? `（后续：${engine.bestLine.join(' ')}）` : ''}`);
  }
  if (engine.alternatives.length > 0) {
    lines.push('- 其他候选：');
    for (const alternative of engine.alternatives) {
      lines.push(`  - ${alternative.san}，${alternative.scoreText}${alternative.gapText ? `，${alternative.gapText}` : ''}`);
    }
  }
  if (engine.replySan) {
    lines.push(`- 对手可能的应手：${engine.replySan}${engine.replyLine.length ? `（后续：${engine.replyLine.join(' ')}）` : ''}`);
  }
  return lines;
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
    lines.push(`- 上一步：${facts.previous.san}（${facts.previous.summary}）`);
  } else {
    lines.push('- 上一步：没有提供');
  }

  if (!options.moveVerified) {
    lines.push('- 注意：前后局面没能核对，不要描述“动了哪个子、吃了什么”这类细节。');
  }

  lines.push(
    '',
    '【局面】',
    `- 阶段：${facts.phase === 'opening' ? '开局' : facts.phase === 'endgame' ? '残局' : '中局'}`,
    `- 轮到谁走：${facts.mover === 'w' ? '黑方' : '白方'}`,
    `- 合法着法数：${facts.legalMoves}${facts.isForced ? '（只有一步，属于被迫）' : ''}`,
    `- 是否被将军：${facts.inCheck ? '是' : '否'}`,
    `- 子力：${facts.material.text}`,
  );

  lines.push(
    '',
    '【现在的威胁】',
    `- 将军：${list(facts.threats.checks, '没有')}`,
    `- 吃子：${list(facts.threats.captures, '没有')}`,
    `- 一步杀：${list(facts.threats.mates, '没有')}`,
  );

  lines.push(
    '',
    '【悬子】',
  );
  if (facts.hanging.length > 0) {
    for (const piece of facts.hanging) {
      lines.push(`- ${piece.color === 'w' ? '白方' : '黑方'} ${piece.square} 的${PIECE_NAME[piece.piece]}`);
    }
  } else {
    lines.push('- 没有发现没人保护的子');
  }

  if (facts.line) {
    lines.push(
      '',
      '【线关系】',
      `- 开放线：${list(facts.line.openFiles, '没有')}`,
      `- 动过的子能打到：${list(facts.line.attacks, '没有')}`,
      `- 动过的子是否有保护：${facts.line.defended ? '有' : '没有'}${facts.line.hanging ? '（并且正被对方攻击）' : ''}`,
    );
  }

  lines.push('', '【引擎参考】', ...engineLines(facts));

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
    '- 最后一行必须是【要点】。',
  );

  return {
    system: SYSTEM_PROMPT,
    user: lines.join('\n'),
    meta,
  };
}
