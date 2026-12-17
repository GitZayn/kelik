# Kelik Chess Training Plan — 2026-12-17

Zain order: chess level user select karega (Easy/Medium/Hard/Expert — shipped in
two-player-games.cjs, choice remembered). Training candidate ships only if better.

## Dataset (licence-checked)
- `azygod/chess-transformer-37m` (Hugging Face): 36,940,877 training positions +
  30,376 held-out Stockfish eval positions + 4,705 tactical puzzles, 6 Elo buckets.
  Derived from Lichess Stockfish Cloud Evaluations + Lichess Tactical Puzzles,
  both CC0 1.0. Dataset released CC0 1.0 (public domain) — commercial use OK,
  credit kept in this file anyway.
- Files: `shards/train_eval_*.bin` (memory-mapped), `data/val_eval.parquet`,
  `data/puzzles_test.parquet`, `loader.py`. Full set is large — do NOT download
  whole; sample first.

## Small-sample plan
1. Download only `data/val_eval.parquet` + `data/puzzles_test.parquet` +
   first 1–2 train shards. Keep under `kelik/model/` (datasets never deleted).
2. Baseline = current engine (`chess-level-benchmark.cjs`): mate-in-1 10/10 all
   levels; avg move Easy 2ms / Medium 17ms / Hard 36ms / Expert 77ms
   (Expert = depth 2 + piece-square tables + no blunder; depth 3 measured
   >60s/move in JS, rejected).
3. Train a small move-ranking / eval model on the sample (CPU-feasible size,
   e.g. distilled piece-square + mobility weights first; NN only if weights win).
4. Benchmark candidate vs baseline:
   - val_eval positions: eval error vs Stockfish score (lower wins)
   - puzzles_test: best-move hit rate
   - mate-in-1 suite + self-play 50 games vs Hard/Expert (win/draw rate)
   - move latency on desktop-class CPU (<300ms/move)
5. Ship rule: candidate replaces Expert eval ONLY if it beats baseline on
   puzzles + self-play without latency regression. Worse candidate never ships;
   Easy/Medium/Hard keep blunder/depth scaling on top of the same engine.

## Status
- Plan + baseline benchmark done 2026-12-17. No model trained/shipped yet.
- Next: sample download + weight-tuning experiment.
