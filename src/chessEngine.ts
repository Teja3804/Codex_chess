import { Chess, Move, PieceSymbol, Square } from "chess.js";

export type Difficulty = "casual" | "club" | "sharp";

export type EngineLine = {
  move: Move | null;
  score: number;
  san: string;
  explanation: string;
};

export type MoveReview = {
  moveNumber: number;
  color: "White" | "Black";
  played: string;
  best: string;
  quality: "Best" | "Good" | "Inaccuracy" | "Mistake" | "Blunder";
  swing: number;
  note: string;
};

const pieceValues: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0
};

const centerSquares = new Set(["d4", "e4", "d5", "e5", "c4", "f4", "c5", "f5"]);

export function depthForDifficulty(difficulty: Difficulty) {
  if (difficulty === "sharp") return 3;
  if (difficulty === "club") return 2;
  return 1;
}

export function evaluateForSide(game: Chess, side: "w" | "b") {
  const raw = evaluateWhite(game);
  return side === "w" ? raw : -raw;
}

export function chooseEngineMove(fen: string, difficulty: Difficulty): EngineLine {
  const depth = depthForDifficulty(difficulty);
  return findBestMove(fen, depth);
}

export function findBestMove(fen: string, depth = 2): EngineLine {
  const game = new Chess(fen);
  const color = game.turn();
  const moves = orderMoves(game.moves({ verbose: true }));

  if (moves.length === 0) {
    return {
      move: null,
      score: evaluateForSide(game, color),
      san: "",
      explanation: "There are no legal moves in this position."
    };
  }

  let bestMove = moves[0];
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const move of moves) {
    const next = new Chess(fen);
    next.move({ from: move.from, to: move.to, promotion: move.promotion });
    const score = -negamax(next, depth - 1, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY, opposite(color));
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return {
    move: bestMove,
    score: Math.round(bestScore),
    san: bestMove.san,
    explanation: explainBestMove(game, bestMove, bestScore)
  };
}

export function reviewGameFromHistory(history: Move[]): MoveReview[] {
  const game = new Chess();
  const reviews: MoveReview[] = [];

  history.forEach((playedMove, index) => {
    const beforeFen = game.fen();
    const side = game.turn();
    const best = findBestMove(beforeFen, 2);
    const beforeScore = evaluateForSide(game, side);
    const bestScore = best.score;
    game.move({ from: playedMove.from, to: playedMove.to, promotion: playedMove.promotion });
    const afterScore = evaluateForSide(game, side);
    const swing = Math.max(0, Math.round(bestScore - afterScore));
    const quality = classifyMove(playedMove.san, best.san, swing);

    reviews.push({
      moveNumber: Math.floor(index / 2) + 1,
      color: side === "w" ? "White" : "Black",
      played: playedMove.san,
      best: best.san || playedMove.san,
      quality,
      swing,
      note: explainReview(quality, playedMove.san, best.san, beforeScore, afterScore)
    });
  });

  return reviews;
}

export function describePosition(game: Chess) {
  const turn = game.turn() === "w" ? "White" : "Black";
  if (game.isCheckmate()) return `${turn} is checkmated. The game is over.`;
  if (game.isStalemate()) return `Stalemate. ${turn} has no legal move but is not in check.`;
  if (game.isDraw()) return "The position is drawn by chess rules.";

  const sideScore = evaluateForSide(game, game.turn());
  const label = Math.abs(sideScore) < 60
    ? "roughly equal"
    : sideScore > 0
      ? `${turn} is better`
      : `${turn} is worse`;
  const check = game.isCheck() ? " The king is in check, so forcing moves matter first." : "";
  return `${turn} to move. The position is ${label}.${check}`;
}

export function legalTargets(game: Chess, from: Square) {
  return game.moves({ square: from, verbose: true }).map((move) => move.to);
}

function negamax(game: Chess, depth: number, alpha: number, beta: number, side: "w" | "b"): number {
  if (game.isCheckmate()) return -100000 - depth;
  if (game.isDraw() || game.isStalemate() || game.isThreefoldRepetition()) return 0;
  if (depth === 0) return evaluateForSide(game, side);

  let best = Number.NEGATIVE_INFINITY;
  const moves = orderMoves(game.moves({ verbose: true }));
  for (const move of moves) {
    game.move({ from: move.from, to: move.to, promotion: move.promotion });
    const score = -negamax(game, depth - 1, -beta, -alpha, opposite(side));
    game.undo();
    best = Math.max(best, score);
    alpha = Math.max(alpha, score);
    if (alpha >= beta) break;
  }
  return best;
}

function evaluateWhite(game: Chess) {
  if (game.isCheckmate()) return game.turn() === "w" ? -100000 : 100000;
  if (game.isDraw() || game.isStalemate() || game.isThreefoldRepetition()) return 0;

  let score = 0;
  const board = game.board();

  for (const row of board) {
    for (const piece of row) {
      if (!piece) continue;
      const value = pieceValues[piece.type];
      score += piece.color === "w" ? value : -value;
    }
  }

  const moves = game.moves({ verbose: true });
  score += game.turn() === "w" ? moves.length * 2 : -moves.length * 2;

  for (const move of moves) {
    const centerBonus = centerSquares.has(move.to) ? 8 : 0;
    score += game.turn() === "w" ? centerBonus : -centerBonus;
    if (move.flags.includes("c")) {
      const captureBonus = 12;
      score += game.turn() === "w" ? captureBonus : -captureBonus;
    }
  }

  return score;
}

function orderMoves(moves: Move[]) {
  return [...moves].sort((a, b) => movePriority(b) - movePriority(a));
}

function movePriority(move: Move) {
  let score = 0;
  if (move.san.includes("#")) score += 10000;
  if (move.san.includes("+")) score += 600;
  if (move.captured) score += (pieceValues[move.captured] || 0) - (pieceValues[move.piece] || 0) / 10;
  if (move.promotion) score += pieceValues[move.promotion];
  if (centerSquares.has(move.to)) score += 20;
  return score;
}

function classifyMove(played: string, best: string, swing: number): MoveReview["quality"] {
  if (played === best) return "Best";
  if (swing < 80) return "Good";
  if (swing < 170) return "Inaccuracy";
  if (swing < 320) return "Mistake";
  return "Blunder";
}

function explainBestMove(game: Chess, move: Move, score: number) {
  const ideas: string[] = [];
  if (move.san.includes("#")) ideas.push("it delivers checkmate");
  else if (move.san.includes("+")) ideas.push("it gives check and limits the reply");
  if (move.captured) ideas.push(`it wins or trades for the ${pieceName(move.captured)}`);
  if (move.promotion) ideas.push(`it promotes to a ${pieceName(move.promotion)}`);
  if (centerSquares.has(move.to)) ideas.push("it improves control of the center");
  if (move.flags.includes("k") || move.flags.includes("q")) ideas.push("it castles the king toward safety");
  if (ideas.length === 0) ideas.push("it improves activity without creating an obvious tactical problem");

  const side = game.turn() === "w" ? "White" : "Black";
  const outlook = score > 120 ? "and leaves this side better" : score < -120 ? "although the position remains difficult" : "and keeps the game balanced";
  return `${side}'s best move is ${move.san}: ${ideas.join(", ")}, ${outlook}.`;
}

function explainReview(
  quality: MoveReview["quality"],
  played: string,
  best: string,
  beforeScore: number,
  afterScore: number
) {
  const delta = Math.round(beforeScore - afterScore);
  if (quality === "Best") return `${played} matched the engine's top choice.`;
  if (quality === "Good") return `${played} was playable. ${best} was slightly more precise.`;
  if (quality === "Inaccuracy") return `${played} lost a little control. ${best} was the cleaner plan.`;
  if (quality === "Mistake") return `${played} gave up about ${Math.max(1, delta)} centipawns of value. ${best} was stronger.`;
  return `${played} allowed a major swing. The better move was ${best}.`;
}

function opposite(color: "w" | "b") {
  return color === "w" ? "b" : "w";
}

function pieceName(piece: PieceSymbol) {
  const names: Record<PieceSymbol, string> = {
    p: "pawn",
    n: "knight",
    b: "bishop",
    r: "rook",
    q: "queen",
    k: "king"
  };
  return names[piece];
}
