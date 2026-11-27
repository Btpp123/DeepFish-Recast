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
    id: 'opera',
    name: '歌剧院之局',
    pgn: `1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5
6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5
11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6
15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#`,
  },
];
