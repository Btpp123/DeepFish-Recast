export interface KnowledgeInput {
  phase: 'opening' | 'middlegame' | 'endgame';
  motifs: string[];
  hasMate: boolean;
  materialDiff: number;
}

export interface KnowledgeResult {
  text: string;
  tags: string[];
  motifs: string[];
  games: string[];
}

const TACTICS = {
  hanging: {
    name: '悬子',
    text: '一个子被对方攻击、又没人保护，通常下一步就会被白吃。',
  },
  pin: {
    name: '牵制',
    text: '一个子挡住后面更大的子（常常是王或后），它一动后面就会出事。',
  },
  fork: {
    name: '捉双',
    text: '一个子同时攻击两个目标，对方只能救一个。',
  },
  backRank: {
    name: '底线杀',
    text: '王被自己的兵堵在底线，对方一个车或后就可能将杀。',
  },
  discovered: {
    name: '闪击',
    text: '一个子让开，后面的车、象或后立刻露出攻击。',
  },
  mateThreat: {
    name: '杀棋威胁',
    text: '对方下一步有直接将杀的手段，必须优先处理。',
  },
} as const;

const OPENING = [
  '先占中心：d4、e4 这类中心兵比边兵更有价值。',
  '先出轻子，再考虑出后；后太早出来容易被追。',
  '王先易位，别让王留在中路。',
];

const ENDGAME = [
  '残局里王是战斗子，应该主动上前。',
  '不要急着推兵，先把对方的子力限制住。',
];

const GAMES = [
  {
    id: 'opera',
    name: '歌剧院之局',
    players: 'Morphy - Duke of Brunswick & Count Isouard',
    event: '1858',
    idea: '快速出子、打开线路、王留在中路被惩罚。',
  },
];

export function buildKnowledge(input: KnowledgeInput): KnowledgeResult {
  const tags = new Set<string>();
  const motifNames: string[] = [];

  if (input.motifs.includes('留下悬子')) tags.add('hanging');
  if (input.motifs.includes('对方有杀棋威胁') || input.hasMate) tags.add('mateThreat');
  if (input.motifs.includes('过早出后')) tags.add('opening');
  if (input.phase === 'opening') tags.add('opening');
  if (input.phase === 'endgame') tags.add('endgame');
  if (input.motifs.includes('引擎首选')) tags.add('best');

  for (const key of ['hanging', 'mateThreat', 'pin', 'fork', 'backRank', 'discovered'] as const) {
    if (tags.has(key)) motifNames.push(TACTICS[key].name);
  }

  const lines: string[] = ['【战术参考 · 通用知识，不是对这盘棋的判断】'];
  lines.push('只有能在事实卡里指出对应着法时才提；对不上就不要硬套。');

  if (motifNames.length > 0) {
    lines.push('');
    lines.push('可能相关的概念：');
    for (const key of ['hanging', 'mateThreat', 'pin', 'fork', 'backRank', 'discovered'] as const) {
      if (!tags.has(key)) continue;
      lines.push(`- ${TACTICS[key].name}：${TACTICS[key].text}`);
    }
  }

  if (input.phase === 'opening') {
    lines.push('');
    lines.push('开局原则：');
    for (const text of OPENING) lines.push(`- ${text}`);
  }
  if (input.phase === 'endgame') {
    lines.push('');
    lines.push('残局原则：');
    for (const text of ENDGAME) lines.push(`- ${text}`);
  }

  const games = input.phase === 'opening'
    ? GAMES.filter((game) => game.id === 'opera').map((game) => game.name)
    : [];

  if (games.length > 0) {
    lines.push('');
    lines.push('经典对局（只作类比，不要照搬）：');
    for (const game of GAMES.filter((item) => item.id === 'opera')) {
      lines.push(`- ${game.name}（${game.players}，${game.event}）：${game.idea}`);
    }
  }

  return {
    text: lines.join('\n'),
    tags: [...tags],
    motifs: motifNames,
    games,
  };
}
