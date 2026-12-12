import type { components } from "../api/schema";
import { user } from "./fixtures";

// Demo library. Main lines only, with links, clocks and comments removed.
export const practiceGames: components["schemas"]["Game"][] = [
  {
    user_id: user.id,
    "id": "f42c534b-2927-5c2a-b0d6-de1a468da553",
    "source_name": "Chess.com",
    "source_type": "upload",
    "user_color": "white",
    "played_at": "2026-12-05",
    "result": "1-0",
    "pgn_text": "[Event \"Chess.com\"]\n[Site \"Chess.com\"]\n[Date \"2026.12.05\"]\n[Round \"-\"]\n[White \"Utsav_8391\"]\n[WhiteElo \"1471\"]\n[Black \"Zh0000pa\"]\n[BlackElo \"1467\"]\n[Result \"1-0\"]\n\n1. e4 g6 2. f4 Bg7 3. Nf3 e6 4. d4 Ne7 5. Be2 O-O 6. O-O h6 7. c3 Kh7 8. Nbd2 d6 9. Bd3 f5 10. e5 a6 11. Bc2 b6 12. Nc4 Bb7 13. Ne3 Nd7 14. a4 Nd5 15. exd6 cxd6 16. Nc4 N7f6 17. Qe2 Re8 18. Qf2 b5 19. axb5 axb5 20. Rxa8 Bxa8 21. Na3 Bc6 22. Bd2 Bf8 23. Re1 Nb6 24. Qh4 Ne4 25. Qxd8 Rxd8 26. Bc1 Nc4 27. Nxc4 bxc4 28. Be3 Be7 29. Ra1 Rd7 30. Ra6 Bb7 31. Ra7 Bd8 32. Ba4 Re7 33. Bb5 Bb6 34. Ra4 d5 35. Ne5 Rg7 36. Be8 g5 37. fxg5 hxg5 38. Rb4 Bd8 39. Rb5 f4 40. Bc1 Bf6 41. Nf7 Kg8 42. Rxb7 Kf8 43. Rb8 Rxf7 44. Bxf7+ Kxf7 45. Rb7+ Kg6 46. Rd7 Kf5 47. h3 g4 48. Rf7 f3 49. hxg4+ Kxg4 50. gxf3+ Kxf3 51. Kf1 Kg4 52. Rb7 e5 53. dxe5 Bxe5 54. Rb5 Nf6 55. Be3 Kf3 56. Bc5 Ke4 57. Be7 Ng4 58. Ke2 Ne3 59. Bg5 Nf5 60. Bc1 Ng3+ 61. Kf2 Nf5 62. Rb7 Kd3 63. Rf7 Nd6 64. Rd7 Kc2 65. Bh6 Kxb2 66. Bd2 Kc2 67. Be1 Ne4+ 68. Ke3 Bxc3 69. Bxc3 Nxc3 70. Kd4 Kd2 71. Re7 Kc2 72. Rh7 Kb3 73. Rh3 Kb4 74. Rxc3 1-0",
    "players": {
      "white": "Utsav_8391",
      "black": "Zh0000pa",
      "white_elo": "1471",
      "black_elo": "1467"
    },
    "event": "Chess.com | 2026-12-05",
    "created_at": "2026-12-05T00:00:00Z"
  },
  {
    user_id: user.id,
    "id": "35b41bd0-a07d-551f-9b0d-06ed99d2223c",
    "source_name": "Chess.com",
    "source_type": "upload",
    "user_color": "black",
    "played_at": "2026-11-29",
    "result": "0-1",
    "pgn_text": "[Event \"Chess.com\"]\n[Site \"Chess.com\"]\n[Date \"2026.11.29\"]\n[Round \"-\"]\n[White \"sarthakjain73\"]\n[WhiteElo \"1394\"]\n[Black \"Utsav_8391\"]\n[BlackElo \"1431\"]\n[Result \"0-1\"]\n\n1. e4 c6 2. Nf3 d5 3. exd5 cxd5 4. d4 Nf6 5. Be2 g6 6. O-O Bg7 7. c3 O-O 8. Bf4 e6 9. Nbd2 Nc6 10. h3 b6 11. a3 Bb7 12. Re1 Ne7 13. Nf1 h6 14. Ng3 Nf5 15. Nxf5 exf5 16. Qc1 Kh7 17. Bb5 Ne4 18. Be5 a6 19. Bxg7 Kxg7 20. Bd3 Nd6 21. Ne5 Qc7 22. Qf4 Ne4 23. Rad1 f6 24. Bxe4 fxe4 25. Nd3 Qd7 26. Nc1 a5 27. Ne2 Ba6 28. Ng3 Bd3 29. Qe3 f5 30. Qc1 f4 31. Ne2 f3 32. Ng3 fxg2 33. Kxg2 Qf7 34. Rd2 Qf3+ 35. Kh2 Qf4 36. Kg2 Rae8 37. Ne2 Qxf2+ 38. Kh1 Bxe2 39. Rdxe2 Qf3+ 40. Rg2 Qxh3+ 41. Rh2 Qf3+ 42. Rg2 Rf4 43. Kg1 Qh3 44. Re3 Qf5 45. Reg3 Rf8 46. Rxg6+ Qxg6 47. Rxg6+ Kxg6 48. Kg2 Rf3 49. Qd1 R8f5 50. Qa4 Rf2+ 51. Kg3 Kg5 52. Qd1 R5f3+ 0-1",
    "players": {
      "white": "sarthakjain73",
      "black": "Utsav_8391",
      "white_elo": "1394",
      "black_elo": "1431"
    },
    "event": "Chess.com | 2026-11-29",
    "created_at": "2026-11-29T00:00:00Z"
  },
  {
    user_id: user.id,
    "id": "29516726-43a5-5077-aefa-1b97f18167ce",
    "source_name": "Chess.com",
    "source_type": "upload",
    "user_color": "white",
    "played_at": "2026-11-24",
    "result": "1-0",
    "pgn_text": "[Event \"Chess.com\"]\n[Site \"Chess.com\"]\n[Date \"2026.11.24\"]\n[Round \"-\"]\n[White \"Utsav_8391\"]\n[WhiteElo \"1429\"]\n[Black \"Spasky33\"]\n[BlackElo \"1437\"]\n[Result \"1-0\"]\n\n1. e4 c6 2. c3 d5 3. exd5 cxd5 4. d4 Nf6 5. h3 Bf5 6. Nf3 e6 7. Be2 Nc6 8. O-O Be7 9. Nbd2 O-O 10. Nb3 h6 11. Be3 a6 12. Re1 b5 13. Nh4 Bh7 14. Qd2 Ne4 15. Qd1 Bxh4 16. Bd3 Rc8 17. Bf4 Na5 18. Bxe4 Bxe4 19. Nxa5 Qxa5 20. Bd6 Rfd8 21. Bc5 Bf6 22. f3 Bg6 23. b4 Qc7 24. Rf1 Qg3 25. Qe2 Re8 26. a4 Rb8 27. axb5 axb5 28. Ra6 Rbd8 29. Bb6 Rd7 30. Qxb5 Rde7 31. Bc5 Qf4 32. Bxe7 Rxe7 33. Ra8+ Kh7 34. Qb8 Qe3+ 35. Kh1 Qxc3 36. Qh8# 1-0",
    "players": {
      "white": "Utsav_8391",
      "black": "Spasky33",
      "white_elo": "1429",
      "black_elo": "1437"
    },
    "event": "Chess.com | 2026-11-24",
    "created_at": "2026-11-24T00:00:00Z"
  },
  {
    user_id: user.id,
    "id": "b519fcf8-0fa0-5c32-9848-258bde04a1c8",
    "source_name": "Chess.com",
    "source_type": "upload",
    "user_color": "black",
    "played_at": "2026-11-23",
    "result": "1-0",
    "pgn_text": "[Event \"Chess.com\"]\n[Site \"Chess.com\"]\n[Date \"2026.11.23\"]\n[Round \"-\"]\n[White \"togaphutasoit44\"]\n[WhiteElo \"1582\"]\n[Black \"Utsav_8391\"]\n[BlackElo \"1429\"]\n[Result \"1-0\"]\n\n1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. h3 e5 7. Be3 Nc6 8. d5 Ne7 9. Be2 Bd7 10. Qd2 Re8 11. O-O a5 12. Rab1 b6 13. a3 Bc8 14. b4 axb4 15. axb4 Bb7 16. c5 dxc5 17. bxc5 Ba6 18. cxb6 cxb6 19. Rxb6 Bxe2 20. Qxe2 Nc8 21. Rb4 Qa5 22. Rfb1 Nd6 23. Bb6 Qa3 24. R1b3 Qc1+ 25. Kh2 Qf4+ 26. g3 Qc1 27. Bc7 Ra1 28. Ne1 Qxe1 29. Qxe1 Rxe1 30. Bxd6 Nd7 31. Rb7 Nf6 32. R3b4 Bf8 33. Bxf8 Kxf8 34. d6 Rd1 35. R4b6 Rd3 36. Rc6 Rd8 37. Rcc7 Ne8 38. Rxf7+ Kg8 39. Nd5 Nxd6 40. Rg7+ Kf8 41. Ra7 Nxe4 42. Rxh7 R3xd5 43. Rh8# 1-0",
    "players": {
      "white": "togaphutasoit44",
      "black": "Utsav_8391",
      "white_elo": "1582",
      "black_elo": "1429"
    },
    "event": "Chess.com | 2026-11-23",
    "created_at": "2026-11-23T00:00:00Z"
  },
  {
    user_id: user.id,
    "id": "c437ac9f-3aac-5c7e-95c6-dbe472e2cb80",
    "source_name": "Chess.com",
    "source_type": "upload",
    "user_color": "white",
    "played_at": "2026-10-14",
    "result": "0-1",
    "pgn_text": "[Event \"Chess.com\"]\n[Site \"Chess.com\"]\n[Date \"2026.10.14\"]\n[Round \"-\"]\n[White \"Utsav_8391\"]\n[WhiteElo \"1445\"]\n[Black \"ShroomknightChess\"]\n[BlackElo \"1480\"]\n[Result \"0-1\"]\n\n1. e4 c6 2. Nc3 d5 3. e5 Bf5 4. d4 e6 5. h3 c5 6. Nce2 Nc6 7. c3 Qb6 8. Nf3 Be4 9. Ng3 Bxf3 10. gxf3 cxd4 11. cxd4 Qxd4 12. Qxd4 Nxd4 13. f4 Nc2+ 14. Ke2 Nxa1 15. Kd2 Bb4+ 16. Kd1 Rc8 17. Bd3 Ne7 18. Be3 O-O 19. Rg1 Bc5 20. Nh5 g6 21. Nf6+ Kg7 22. Bxc5 Rxc5 23. Nd7 Rfc8 24. Nxc5 Rxc5 25. Kd2 Nf5 26. Rxa1 Nd4 27. h4 Nf3+ 28. Ke2 Nxh4 29. Kf1 Nf5 30. Kg2 b6 31. Re1 a5 32. a3 Nh4+ 33. Kg3 Nf5+ 34. Kg2 b5 35. Rd1 b4 36. axb4 axb4 37. Ra1 Rc7 38. Ra4 Rb7 39. Ra1 h5 40. Rc1 Nd4 41. Kg3 Nb3 42. Rc6 Na5 43. Rc8 b3 44. Rc5 Nc4 45. Bxc4 dxc4 46. Rxc4 f6 47. exf6+ Kxf6 48. Rc5 Rb6 49. Kh4 Rd6 50. Kg3 Rd3+ 51. Kh4 Rd2 52. Rb5 Rxb2 53. Kg3 Rb1 54. Kf3 b2 55. Rb6 h4 56. Rb8 h3 57. Rb3 h2 58. Kg2 h1=Q+ 59. Kg3 Rg1# 0-1",
    "players": {
      "white": "Utsav_8391",
      "black": "ShroomknightChess",
      "white_elo": "1445",
      "black_elo": "1480"
    },
    "event": "Chess.com | 2026-10-14",
    "created_at": "2026-10-14T00:00:00Z"
  },
  {
    user_id: user.id,
    "id": "c26098f4-4065-5278-b25a-99f7ba81e305",
    "source_name": "Chess.com",
    "source_type": "upload",
    "user_color": "black",
    "played_at": "2026-10-12",
    "result": "0-1",
    "pgn_text": "[Event \"Chess.com\"]\n[Site \"Chess.com\"]\n[Date \"2026.10.12\"]\n[Round \"-\"]\n[White \"kencoott\"]\n[WhiteElo \"1450\"]\n[Black \"Utsav_8391\"]\n[BlackElo \"1462\"]\n[Result \"0-1\"]\n\n1. e4 c6 2. f4 d5 3. Nf3 dxe4 4. Ng5 Nf6 5. Nc3 e6 6. Ngxe4 Nxe4 7. Nxe4 Be7 8. Bc4 Bc5 9. c3 Nd7 10. d4 Bb6 11. Nd6+ Kf8 12. O-O Nf6 13. f5 Qxd6 14. fxe6 Bxe6 15. Bxe6 Qxe6 16. Bg5 Bd8 17. Qf3 Be7 18. Rae1 Qd7 19. c4 Re8 20. d5 cxd5 21. cxd5 h6 22. Bxf6 Bxf6 23. Rxe8+ Qxe8 24. d6 Bd4+ 25. Kh1 Kg8 26. Qxb7 Kh7 27. Qxf7 Qxf7 28. Rxf7 Rd8 29. d7 Bxb2 30. h3 Ba3 31. g4 Kg6 32. Rf5 Rxd7 33. h4 Be7 34. h5+ Kh7 35. a4 Bg5 36. Kg2 Kg8 37. Kf3 Rd4 38. a5 Ra4 39. Ke2 Rxg4 40. Rb5 Ra4 41. Rb8+ Kf7 42. Rb7+ Be7 43. Rxa7 Kf6 44. Kd3 Bb4 45. Kc4 Be1+ 46. Kb5 Rxa5+ 47. Rxa5 Bxa5 48. Kxa5 Kg5 49. Kb4 Kxh5 50. Kc4 Kg4 51. Kd3 Kf3 52. Kd4 g5 53. Ke5 g4 54. Kf5 g3 55. Kg6 g2 56. Kh5 g1=Q 57. Kh4 Qg4# 0-1",
    "players": {
      "white": "kencoott",
      "black": "Utsav_8391",
      "white_elo": "1450",
      "black_elo": "1462"
    },
    "event": "Chess.com | 2026-10-12",
    "created_at": "2026-10-12T00:00:00Z"
  },
  {
    user_id: user.id,
    "id": "67970641-2a89-539b-ab0c-92623dae1e06",
    "source_name": "Lichess",
    "source_type": "upload",
    "user_color": "white",
    "played_at": "2026-06-20",
    "result": "0-1",
    "pgn_text": "[Event \"Lichess\"]\n[Site \"Lichess\"]\n[Date \"2026.06.20\"]\n[Round \"-\"]\n[White \"MR_D3VIL\"]\n[WhiteElo \"1777\"]\n[Black \"Tarunverma5\"]\n[BlackElo \"1500\"]\n[Result \"0-1\"]\n\n1. e4 e5 2. Nc3 Nc6 3. Bc4 Nf6 4. d3 Bb4 5. Bd2 d6 6. h3 Be6 7. Bb3 a5 8. Nf3 h6 9. Nd5 Bxd2+ 10. Qxd2 Ne7 11. c4 c6 12. Nxf6+ gxf6 13. Bc2 Qd7 14. Qe3 h5 15. Nd2 Rg8 16. O-O-O Rxg2 17. Rdg1 Rxg1+ 18. Rxg1 O-O-O 19. Qa7 Qc7 20. Nb3 Bxh3 21. Nxa5 b6 22. Qa6+ Kd7 23. Nb7 Rb8 24. Rg7 Be6 25. c5 Qxb7 26. Qa3 bxc5 27. Bb3 Bxb3 28. axb3 Qxb3 29. Qxb3 Rxb3 30. Rxf7 Ke6 31. Rh7 Rxd3 32. Rxh5 Rf3 33. Rh2 d5 34. exd5+ cxd5 35. Kd2 d4 36. Rh8 Rxf2+ 37. Kd3 Rxb2 38. Ke4 Rb3 39. Rh6 Re3# 0-1",
    "players": {
      "white": "MR_D3VIL",
      "black": "Tarunverma5",
      "white_elo": "1777",
      "black_elo": "1500"
    },
    "event": "Lichess | 2026-06-20",
    "created_at": "2026-06-20T00:00:00Z"
  },
  {
    user_id: user.id,
    "id": "77d553c7-8775-5caa-84a8-5c92caa4524e",
    "source_name": "Lichess",
    "source_type": "upload",
    "user_color": "white",
    "played_at": "2025-11-27",
    "result": "1-0",
    "pgn_text": "[Event \"Lichess\"]\n[Site \"Lichess\"]\n[Date \"2025.11.27\"]\n[Round \"-\"]\n[White \"MR_D3VIL\"]\n[WhiteElo \"1802\"]\n[Black \"PhilippeKrg\"]\n[BlackElo \"1745\"]\n[Result \"1-0\"]\n\n1. d4 f5 2. Nf3 Nf6 3. g3 g6 4. Bg2 Bg7 5. O-O O-O 6. c4 d6 7. e3 Nbd7 8. b3 e5 9. Bb2 e4 10. Ng5 Qe8 11. d5 Nc5 12. Na3 Bd7 13. Rb1 Nd3 14. Nh3 Nxb2 15. Rxb2 Nxd5 16. Rc2 Nb4 17. Rc1 Bb2 18. Nb5 Bxb5 19. cxb5 Bxc1 20. Qxc1 Qd7 21. Qc4+ d5 22. Qxb4 a5 23. bxa6 Rxa6 24. Qxb7 Rxa2 25. Nf4 Ra5 26. Rd1 Rb5 27. Rxd5 Rxb7 28. Rxd7 Rxb3 29. Bf1 c6 30. Bc4+ Kh8 31. Bxb3 Rb8 32. Bc4 Rb1+ 33. Kg2 Rc1 34. Be2 Kg8 35. Ne6 Re1 36. Bc4 Rc1 37. Ba2 Rc2 38. Ra7 Kh8 39. Ng5 h6 40. Rh7# 1-0",
    "players": {
      "white": "MR_D3VIL",
      "black": "PhilippeKrg",
      "white_elo": "1802",
      "black_elo": "1745"
    },
    "event": "Lichess | 2025-11-27",
    "created_at": "2025-11-27T00:00:00Z"
  },
  {
    user_id: user.id,
    "id": "4743cd3f-1a6f-5e1c-a6ee-34b43de72943",
    "source_name": "Lichess",
    "source_type": "upload",
    "user_color": "white",
    "played_at": "2025-11-01",
    "result": "1-0",
    "pgn_text": "[Event \"Lichess\"]\n[Site \"Lichess\"]\n[Date \"2025.11.01\"]\n[Round \"-\"]\n[White \"MR_D3VIL\"]\n[WhiteElo \"1755\"]\n[Black \"NonsoDan\"]\n[BlackElo \"1834\"]\n[Result \"1-0\"]\n\n1. d4 d5 2. Nf3 Nc6 3. g3 Nf6 4. Bg2 Bf5 5. O-O e6 6. b3 Be7 7. Bb2 Nb4 8. Na3 O-O 9. c3 Nc6 10. e3 Ne4 11. Nc2 a5 12. c4 dxc4 13. bxc4 Nb4 14. a3 Nxc2 15. Qxc2 Nd6 16. Qc1 Qd7 17. Ne5 Qc8 18. c5 Nb5 19. Re1 c6 20. Qd2 f6 21. Nc4 e5 22. Nb6 Qc7 23. Nxa8 Rxa8 24. Rac1 exd4 25. exd4 Rd8 26. Qe3 Bf8 27. Qb3+ Kh8 28. d5 Na7 29. d6 Qd7 30. Re3 Nb5 31. Rce1 Bg6 32. a4 Na7 33. Qb6 Nc8 34. Qxa5 h6 35. Qb4 Na7 36. Qh4 Kh7 37. Bh3 Qf7 38. Qb4 f5 39. Qb6 Nc8 40. Qxd8 Na7 41. d7 Qd5 42. Qxf8 Qxd7 43. Re7 Qxe7 44. Rxe7 Bf7 45. Qxg7# 1-0",
    "players": {
      "white": "MR_D3VIL",
      "black": "NonsoDan",
      "white_elo": "1755",
      "black_elo": "1834"
    },
    "event": "Lichess | 2025-11-01",
    "created_at": "2025-11-01T00:00:00Z"
  },
  {
    user_id: user.id,
    "id": "b5a9c873-4ee9-512d-964c-350e34e63bb1",
    "source_name": "Lichess",
    "source_type": "upload",
    "user_color": "white",
    "played_at": "2025-10-26",
    "result": "1-0",
    "pgn_text": "[Event \"Lichess\"]\n[Site \"Lichess\"]\n[Date \"2025.10.26\"]\n[Round \"-\"]\n[White \"MR_D3VIL\"]\n[WhiteElo \"1700\"]\n[Black \"AndriiTretiakov\"]\n[BlackElo \"1759\"]\n[Result \"1-0\"]\n\n1. e4 c5 2. c3 Nc6 3. d4 cxd4 4. cxd4 d5 5. e5 Bf5 6. Nf3 e6 7. Be2 Bb4+ 8. Nc3 Qa5 9. Bd2 Nge7 10. O-O O-O 11. a3 Bxc3 12. bxc3 Qd8 13. h3 h6 14. Qc1 Kh7 15. Bd1 Bd3 16. Bc2 Bxc2 17. Qxc2+ Kh8 18. g4 f6 19. Kg2 fxe5 20. dxe5 d4 21. cxd4 Nxd4 22. Nxd4 Qxd4 23. Rfe1 Qxf2+ 24. Kh1 Qg3 25. Be3 Qxh3+ 26. Qh2 Qxh2+ 27. Kxh2 Nd5 28. Bc5 Rf4 29. Kg3 b6 30. Bd6 Rc8 31. Rac1 Rcc4 32. Rxc4 Rxc4 33. Rf1 b5 34. Rf8+ Kh7 35. Re8 Ne3 36. Kf3 Nxg4 37. Rxe6 a5 38. Re7 b4 39. axb4 axb4 40. Rb7 h5 41. e6 Nf6 42. e7 h4 43. Bxb4 Kh6 44. Bd6 g5 45. Rb6 Kh5 46. Be5 Nd7 47. e8=Q# 1-0",
    "players": {
      "white": "MR_D3VIL",
      "black": "AndriiTretiakov",
      "white_elo": "1700",
      "black_elo": "1759"
    },
    "event": "Lichess | 2025-10-26",
    "created_at": "2025-10-26T00:00:00Z"
  },
  {
    user_id: user.id,
    "id": "cc1c57b3-f1b6-510e-aabf-a668fdb5b704",
    "source_name": "Lichess",
    "source_type": "upload",
    "user_color": "white",
    "played_at": "2025-10-18",
    "result": "1-0",
    "pgn_text": "[Event \"Lichess\"]\n[Site \"Lichess\"]\n[Date \"2025.10.18\"]\n[Round \"-\"]\n[White \"MR_D3VIL\"]\n[WhiteElo \"1693\"]\n[Black \"nezhfredinov\"]\n[BlackElo \"1680\"]\n[Result \"1-0\"]\n\n1. e4 g6 2. Nc3 Bg7 3. d3 d6 4. Be3 Nf6 5. Qd2 h6 6. h3 Nbd7 7. Nf3 b6 8. Be2 a6 9. O-O Bb7 10. Nd1 e5 11. c3 Nh5 12. d4 f5 13. d5 f4 14. Bxf4 Nxf4 15. Nh2 Nf6 16. Qe3 Bc8 17. Bd3 N6h5 18. Bc2 Nxh3+ 19. gxh3 Nf4 20. Nf3 Bxh3 21. Re1 g5 22. Nh2 g4 23. Qg3 Qg5 24. Ne3 Rf8 25. Nexg4 Bxg4 26. Qxg4 Qxg4+ 27. Nxg4 Rg8 28. f3 h5 29. Nh2 Bh6+ 30. Kf2 Rg2+ 31. Ke3 Rxc2 32. Rg1 Nh3+ 33. Kd3 Rxh2 34. Rg8+ Kf7 35. Rxa8 Rd2+ 36. Kc4 b5+ 37. Kb3 Nf2 38. Rc8 Bg5 39. Rxc7+ Be7 40. Rc6 a5 41. Rb1 h4 42. Rc8 h3 43. Rh8 Nd3 44. Rh7+ Ke8 45. a4 bxa4+ 46. Kxa4 Nxb2+ 47. Kxa5 Nc4+ 48. Kb4 Nb2 49. Rxh3 Nd3+ 50. Kb3 Rf2 51. Rd1 Nc5+ 52. Kb4 Rb2+ 53. Kc4 Kd7 54. Rf1 Rc2 55. Rh5 Na4 56. Kb3 Rxc3+ 57. Kxa4 Bd8 58. Rh7+ Kc8 59. Rh8 Kd7 60. f4 exf4 61. Rxf4 Bg5 62. Rg4 Be7 63. Rh7 Re3 64. Rf4 Re1 65. Kb4 Rb1+ 66. Kc4 Rc1+ 67. Kd3 Rd1+ 68. Ke2 Rd4 69. Ke3 Rd1 70. Rff7 Re1+ 71. Kd3 Rd1+ 72. Ke2 Rd4 73. Rxe7+ Kd8 74. Ra7 Rxe4+ 75. Kd3 1-0",
    "players": {
      "white": "MR_D3VIL",
      "black": "nezhfredinov",
      "white_elo": "1693",
      "black_elo": "1680"
    },
    "event": "Lichess | 2025-10-18",
    "created_at": "2025-10-18T00:00:00Z"
  },
  {
    user_id: user.id,
    "id": "6d31aa81-50cc-5add-a5be-cb50731abf0e",
    "source_name": "Lichess",
    "source_type": "upload",
    "user_color": "white",
    "played_at": "2025-10-04",
    "result": "1-0",
    "pgn_text": "[Event \"Lichess\"]\n[Site \"Lichess\"]\n[Date \"2025.10.04\"]\n[Round \"-\"]\n[White \"MR_D3VIL\"]\n[WhiteElo \"1693\"]\n[Black \"citroen16\"]\n[BlackElo \"1685\"]\n[Result \"1-0\"]\n\n1. d4 d5 2. Nf3 Bg4 3. e3 Nf6 4. h3 Bh5 5. Nbd2 a6 6. Be2 e6 7. O-O Bd6 8. c4 c6 9. Qb3 Qc7 10. Re1 b5 11. c5 Be7 12. Qa3 Bd8 13. Nb3 a5 14. Bd2 a4 15. Nc1 Qe7 16. Nd3 Bc7 17. Qc3 Ne4 18. Qc1 O-O 19. g4 Bg6 20. Kg2 f5 21. g5 Bh5 22. Nde5 Bxe5 23. dxe5 Bxf3+ 24. Bxf3 Qxg5+ 25. Kf1 Nd7 26. Ke2 Nxe5 27. Bc3 Nxf3 28. Kxf3 Qh5+ 29. Kg2 f4 30. Rg1 f3+ 31. Kf1 Qxh3+ 32. Ke1 g6 33. Be5 Rf5 34. Bd6 Qh4 35. Rf1 Rg5 36. Qc2 Rg2 37. b3 Kf7 38. bxa4 Rxa4 39. a3 Rc4 40. Qb2 Qd8 41. a4 Nxd6 42. cxd6 Qxd6 43. axb5 cxb5 44. Ra7+ Ke8 45. Qh8+ Qf8 46. Ra8+ Ke7 47. Qxf8+ Kd7 48. Qe8+ Kc7 49. Qe7+ Kb6 50. Kd2 b4 51. Rb8+ Ka5 52. Qa7# 1-0",
    "players": {
      "white": "MR_D3VIL",
      "black": "citroen16",
      "white_elo": "1693",
      "black_elo": "1685"
    },
    "event": "Lichess | 2025-10-04",
    "created_at": "2025-10-04T00:00:00Z"
  }
];
