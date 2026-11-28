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
    id: 'london-rapid',
    name: '伦敦体系 · 实战对局',
    pgn: `[Event "rated rapid game"]
[Site "https://lichess.org/game/5oSzyyif"]
[Date "2026.11.05"]
[Round "-"]
[White "Btpp"]
[Black "Barni0102"]
[Result "1-0"]
[GameId "5oSzyyif"]
[UTCDate "2026.11.05"]
[UTCTime "11:28:13"]
[WhiteElo "1124"]
[BlackElo "1144"]
[WhiteRatingDiff "+9"]
[BlackRatingDiff "-7"]
[Variant "Standard"]
[TimeControl "900+10"]
[ECO "D00"]
[Opening "Queen's Pawn Game: Accelerated London System"]
[Termination "Normal"]
[Annotator "lichess.org"]

1. d4 { [%eval 0.15] [%clk 0:15:00] } 1... d5 { [%eval 0.27] [%clk 0:15:00] } 2. Bf4 { [%eval 0.0] [%clk 0:15:08] } { D00 Queen's Pawn Game: Accelerated London System } 2... Nc6 { [%eval 0.3] [%clk 0:15:02] } 3. Nf3 { [%eval 0.23] [%clk 0:15:12] } 3... Nf6 { [%eval 0.39] [%clk 0:15:00] } 4. h3 { [%eval 0.05] [%clk 0:15:20] } 4... Bf5 { [%eval 0.08] [%clk 0:14:51] } 5. a3 { [%eval -0.02] [%clk 0:15:13] } 5... h5 { [%eval 0.4] [%clk 0:13:58] } 6. e3 { [%eval 0.53] [%clk 0:14:55] } 6... e6 { [%eval 0.52] [%clk 0:13:45] } 7. c4 { [%eval 0.32] [%clk 0:15:01] } 7... Bd6 { [%eval 0.49] [%clk 0:13:11] } 8. Bg5 { [%eval 0.46] [%clk 0:13:49] } 8... Qd7 { [%eval 0.99] [%clk 0:12:47] } 9. c5 { [%eval 0.99] [%clk 0:11:36] } 9... Be7 { [%eval 1.02] [%clk 0:12:32] } 10. Qb3?! { (1.02 → 0.16) Inaccuracy. Bb5 was best. } { [%eval 0.16] [%clk 0:11:14] } (10. Bb5 Qc8 11. Nc3 Ne4 12. Bxe7 Kxe7 13. Bd3 Qd7 14. O-O Kf8 15. Rc1 Rh6) 10... Ne4 { [%eval 0.47] [%clk 0:11:56] } 11. Bxe7 { [%eval 0.44] [%clk 0:10:47] } 11... Qxe7?? { (0.44 → 5.87) Blunder. Kxe7 was best. } { [%eval 5.87] [%clk 0:11:37] } (11... Kxe7 12. Bb5 a6 13. Ba4 b5 14. cxb6 Qd6 15. bxc7 Na5 16. Qb4 Nc4 17. Ne5) 12. Qxb7 { [%eval 5.44] [%clk 0:10:31] } 12... Kd7?! { (5.44 → 10.05) Inaccuracy. O-O was best. } { [%eval 10.05] [%clk 0:10:47] } (12... O-O 13. Qxc6 Rab8 14. b4 a5 15. Qa4 axb4 16. axb4 g5 17. Qb3 Rfe8 18. Nbd2) 13. Ne5+ { [%eval 10.64] [%clk 0:07:57] } 13... Nxe5?! { (10.64 → Mate in 3) Checkmate is now unavoidable. Ke8 was best. } { [%eval #3] [%clk 0:10:44] } (13... Ke8 14. Nxc6 Qh4 15. g3 Qf6 16. Qxa8+ Kd7 17. Qxa7 Rc8 18. Nd2 Nxf2 19. Ne5+) 14. Bb5+ { [%eval #2] [%clk 0:07:59] } 14... Kd8 { [%eval #1] [%clk 0:09:59] } 15. Qxa8# { [%eval #0] [%clk 0:07:50] } { White wins by checkmate. } 1-0`,
  },
  {
    id: 'opera',
    name: '歌剧院之局',
    pgn: `1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5
6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5
11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6
15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#`,
  },
  {
    id: 'legal',
    name: '莱加尔杀法',
    pgn: '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0',
  },
  {
    id: 'smother',
    name: '闷杀陷阱',
    pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1',
  },
];
