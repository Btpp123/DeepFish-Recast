export interface SampleGame {
  id: string;
  name: string;
  pgn: string;
}

export const SAMPLES: SampleGame[] = [
  {
    id: 'fool',
    name: '愚人将杀',
    pgn: '1. f3 e5 2. g4 Qh4#',
  },
  {
    id: 'scholar',
    name: '学者将杀',
    pgn: '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#',
  },
  {
    id: 'nimzo',
    name: '王兵开局 · 尼姆佐维奇防御',
    pgn: `[Event "对局训练"]
[Site "国象联盟"]
[Date "2026.09.07"]
[Round "1"]
[White "人类"]
[Black "人类"]
[Result "1-0"]
[ECO "B00"]
[Opening "王兵开局"]
[Variation "王兵开局 尼姆佐维奇防御"]

1. e4 Nc6 2. d4 d5 3. exd5 Qxd5 4. Nf3 Bg4 5. Be2 O-O-O 6. c4 Qh5 7. d5 Bxf3
8. Bxf3 Qe5+ 9. Be3 Qxb2 10. O-O Qxa1 11. dxc6 Rxd1 12. cxb7+ Kb8 13. Rxd1 c6
14. Bxc6 Kc7 15. Rd7+ Kxc6 16. b8=N# 1-0`,
  },
  {
    id: 'opera',
    name: '歌剧院之局',
    pgn: `1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5
6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5
11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6
15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#`,
  },
];
