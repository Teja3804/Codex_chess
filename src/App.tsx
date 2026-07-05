import { useEffect, useMemo, useRef, useState } from "react";
import { Chess, Move, Square } from "chess.js";
import {
  ArrowLeft,
  Bot,
  Brain,
  Clipboard,
  Crown,
  FlipHorizontal2,
  History,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Swords,
  UserRound,
  UsersRound
} from "lucide-react";
import {
  chooseEngineMove,
  describePosition,
  Difficulty,
  findBestMove,
  legalTargets,
  reviewGameFromHistory,
  MoveReview
} from "./chessEngine";

type Mode = "computer" | "local";
type ChatMessage = {
  role: "coach" | "player";
  text: string;
};

const files = ["a", "b", "c", "d", "e", "f", "g", "h"];
const ranks = ["8", "7", "6", "5", "4", "3", "2", "1"];
const pieceIcons: Record<string, string> = {
  wp: "♙",
  wn: "♘",
  wb: "♗",
  wr: "♖",
  wq: "♕",
  wk: "♔",
  bp: "♟",
  bn: "♞",
  bb: "♝",
  br: "♜",
  bq: "♛",
  bk: "♚"
};

export function App() {
  const [game, setGame] = useState(() => new Chess());
  const [mode, setMode] = useState<Mode>("computer");
  const [playerColor, setPlayerColor] = useState<"w" | "b">("w");
  const [difficulty, setDifficulty] = useState<Difficulty>("club");
  const [selected, setSelected] = useState<Square | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chat, setChat] = useState<ChatMessage[]>([
    {
      role: "coach",
      text: "Make a move or ask me about the position. After the game, I will review every move and point out the best alternatives."
    }
  ]);
  const [copied, setCopied] = useState<"fen" | "pgn" | null>(null);
  const engineTimer = useRef<number | null>(null);

  const history = game.history({ verbose: true }) as Move[];
  const reviews = useMemo(() => reviewGameFromHistory(history), [history.map((move) => move.san).join(" ")]);
  const bestLine = useMemo(() => findBestMove(game.fen(), difficulty === "sharp" ? 3 : 2), [game.fen(), difficulty]);
  const gameStatus = getGameStatus(game);
  const legalMoves = selected ? legalTargets(game, selected) : [];
  const playerCanMove = mode === "local" || game.turn() === playerColor || game.isGameOver();
  const boardSquares = getSquares(flipped);

  useEffect(() => {
    if (mode !== "computer" || game.isGameOver() || game.turn() === playerColor || thinking) return;
    setThinking(true);
    engineTimer.current = window.setTimeout(() => {
      const engineChoice = chooseEngineMove(game.fen(), difficulty);
      if (engineChoice.move) {
        makeMove(engineChoice.move.from, engineChoice.move.to, engineChoice.move.promotion);
        pushCoach(`System played ${engineChoice.san}. ${engineChoice.explanation}`);
      }
      setThinking(false);
    }, 420);
    return () => {
      if (engineTimer.current) window.clearTimeout(engineTimer.current);
    };
  }, [game.fen(), mode, playerColor, difficulty]);

  useEffect(() => {
    if (!game.isGameOver()) return;
    const summary = summarizeGame(game, reviews);
    pushCoach(summary);
  }, [game.isGameOver()]);

  function makeMove(from: Square, to: Square, promotion = "q") {
    const next = cloneGame(game);
    try {
      next.move({ from, to, promotion });
      setGame(next);
      setSelected(null);
      return true;
    } catch {
      return false;
    }
  }

  function handleSquare(square: Square) {
    if (!playerCanMove || thinking) return;
    const piece = game.get(square);
    if (selected) {
      if (makeMove(selected, square)) return;
      setSelected(null);
    }
    if (piece && piece.color === game.turn()) {
      setSelected(square);
    }
  }

  function reset(nextMode = mode, nextColor = playerColor) {
    if (engineTimer.current) window.clearTimeout(engineTimer.current);
    setGame(new Chess());
    setSelected(null);
    setThinking(false);
    setMode(nextMode);
    setPlayerColor(nextColor);
    setChat([
      {
        role: "coach",
        text: "New game started. I will track the position and review the game when it ends."
      }
    ]);
  }

  function undo() {
    const next = cloneGame(game);
    next.undo();
    if (mode === "computer") next.undo();
    setGame(next);
    setSelected(null);
  }

  function pushCoach(text: string) {
    setChat((messages) => {
      const last = messages[messages.length - 1];
      if (last?.role === "coach" && last.text === text) return messages;
      return [...messages, { role: "coach", text }];
    });
  }

  function sendChat(prompt = chatInput) {
    const question = prompt.trim();
    if (!question) return;
    setChatInput("");
    const answer = answerCoachQuestion(question, game, bestLine, reviews);
    setChat((messages) => [...messages, { role: "player", text: question }, { role: "coach", text: answer }]);
  }

  function quickAsk(question: string) {
    sendChat(question);
  }

  async function copy(value: string, type: "fen" | "pgn") {
    await navigator.clipboard.writeText(value);
    setCopied(type);
    window.setTimeout(() => setCopied(null), 1300);
  }

  return (
    <main className="app-shell">
      <section className="topbar">
        <div>
          <div className="brand-row">
            <Crown size={28} />
            <h1>Codex Chess Coach</h1>
          </div>
          <p>Play, review, and ask the coach what your move changed.</p>
        </div>
        <div className="mode-controls" aria-label="Game mode">
          <button className={mode === "computer" ? "active" : ""} onClick={() => reset("computer", playerColor)}>
            <Bot size={18} /> System
          </button>
          <button className={mode === "local" ? "active" : ""} onClick={() => reset("local", playerColor)}>
            <UsersRound size={18} /> 1 vs 1
          </button>
        </div>
      </section>

      <section className="workspace">
        <aside className="left-panel">
          <div className="status-card">
            <div className="status-header">
              <Swords size={20} />
              <span>{gameStatus}</span>
            </div>
            <p>{describePosition(game)}</p>
          </div>

          <div className="controls-grid">
            <label>
              Difficulty
              <select value={difficulty} onChange={(event) => setDifficulty(event.target.value as Difficulty)}>
                <option value="casual">Casual</option>
                <option value="club">Club</option>
                <option value="sharp">Sharp</option>
              </select>
            </label>
            <label>
              Your color
              <select value={playerColor} onChange={(event) => reset(mode, event.target.value as "w" | "b")}>
                <option value="w">White</option>
                <option value="b">Black</option>
              </select>
            </label>
          </div>

          <div className="tool-row">
            <button onClick={() => reset()}><RefreshCw size={18} /> New</button>
            <button onClick={undo} disabled={history.length === 0}><ArrowLeft size={18} /> Undo</button>
            <button onClick={() => setFlipped((value) => !value)}><FlipHorizontal2 size={18} /> Flip</button>
          </div>

          <div className="best-card">
            <div className="panel-title"><Brain size={18} /> Best move now</div>
            <strong>{bestLine.san || "No legal move"}</strong>
            <p>{bestLine.explanation}</p>
          </div>

          <div className="export-row">
            <button onClick={() => copy(game.fen(), "fen")}><Clipboard size={17} /> {copied === "fen" ? "Copied FEN" : "Copy FEN"}</button>
            <button onClick={() => copy(game.pgn(), "pgn")}><Clipboard size={17} /> {copied === "pgn" ? "Copied PGN" : "Copy PGN"}</button>
          </div>
        </aside>

        <section className="board-zone">
          <div className="board-frame">
            <div className="thinking-strip" aria-live="polite">
              {thinking ? "System is calculating..." : `${game.turn() === "w" ? "White" : "Black"} to move`}
            </div>
            <div className="board" role="grid" aria-label="Chess board">
              {boardSquares.map((square) => {
                const piece = game.get(square);
                const isLight = (files.indexOf(square[0]) + Number(square[1])) % 2 === 1;
                const isSelected = selected === square;
                const isTarget = legalMoves.includes(square);
                return (
                  <button
                    key={square}
                    className={`square ${isLight ? "light" : "dark"} ${isSelected ? "selected" : ""} ${isTarget ? "target" : ""}`}
                    onClick={() => handleSquare(square)}
                    role="gridcell"
                    aria-label={square}
                  >
                    <span className="coordinate file">{square[1] === (flipped ? "1" : "8") ? square[0] : ""}</span>
                    <span className="coordinate rank">{square[0] === (flipped ? "h" : "a") ? square[1] : ""}</span>
                    <span className={`piece ${piece?.color === "b" ? "black-piece" : ""}`}>
                      {piece ? pieceIcons[`${piece.color}${piece.type}`] : ""}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <aside className="right-panel">
          <div className="tabs-title"><History size={18} /> Moves</div>
          <div className="move-list">
            {history.length === 0 ? <p className="empty">No moves yet.</p> : renderHistory(history)}
          </div>

          <div className="tabs-title"><RotateCcw size={18} /> Review</div>
          <div className="review-list">
            {reviews.length === 0 ? (
              <p className="empty">Move review appears as the game develops.</p>
            ) : (
              reviews.slice(-8).reverse().map((review, index) => <ReviewItem review={review} key={`${review.moveNumber}-${review.color}-${index}`} />)
            )}
          </div>
        </aside>
      </section>

      <section className="coach-panel">
        <div className="coach-header">
          <div><MessageSquare size={19} /> Coach chat</div>
          <div className="quick-buttons">
            <button onClick={() => quickAsk("What is the best move?")}>Best move</button>
            <button onClick={() => quickAsk("Was my last move good?")}>Last move</button>
            <button onClick={() => quickAsk("Summarize the game")}>Summary</button>
          </div>
        </div>
        <div className="chat-log">
          {chat.map((message, index) => (
            <div className={`message ${message.role}`} key={`${message.role}-${index}`}>
              <span>{message.role === "coach" ? <Bot size={16} /> : <UserRound size={16} />}</span>
              <p>{message.text}</p>
            </div>
          ))}
        </div>
        <form
          className="chat-input"
          onSubmit={(event) => {
            event.preventDefault();
            sendChat();
          }}
        >
          <input
            value={chatInput}
            onChange={(event) => setChatInput(event.target.value)}
            placeholder="Ask: what was wrong with my move, what should I play, or why is this best?"
          />
          <button type="submit">Ask</button>
        </form>
      </section>
    </main>
  );
}

function ReviewItem({ review }: { review: MoveReview }) {
  return (
    <div className={`review-item ${review.quality.toLowerCase()}`}>
      <div>
        <strong>{review.moveNumber}. {review.color} {review.played}</strong>
        <span>{review.quality}</span>
      </div>
      <p>{review.note}</p>
    </div>
  );
}

function renderHistory(history: Move[]) {
  const rows = [];
  for (let i = 0; i < history.length; i += 2) {
    rows.push(
      <div className="move-row" key={i}>
        <span>{i / 2 + 1}.</span>
        <strong>{history[i]?.san}</strong>
        <strong>{history[i + 1]?.san || ""}</strong>
      </div>
    );
  }
  return rows;
}

function getSquares(flipped: boolean) {
  const rankOrder = flipped ? [...ranks].reverse() : ranks;
  const fileOrder = flipped ? [...files].reverse() : files;
  return rankOrder.flatMap((rank) => fileOrder.map((file) => `${file}${rank}` as Square));
}

function getGameStatus(game: Chess) {
  if (game.isCheckmate()) return `Checkmate: ${game.turn() === "w" ? "Black" : "White"} wins`;
  if (game.isStalemate()) return "Draw by stalemate";
  if (game.isThreefoldRepetition()) return "Draw by repetition";
  if (game.isInsufficientMaterial()) return "Draw by insufficient material";
  if (game.isDraw()) return "Draw";
  if (game.isCheck()) return `${game.turn() === "w" ? "White" : "Black"} is in check`;
  return "Game in progress";
}

function cloneGame(game: Chess) {
  const next = new Chess();
  const pgn = game.pgn();
  if (pgn) next.loadPgn(pgn);
  return next;
}

function answerCoachQuestion(question: string, game: Chess, bestLine: ReturnType<typeof findBestMove>, reviews: MoveReview[]) {
  const lower = question.toLowerCase();
  const last = reviews[reviews.length - 1];
  if (lower.includes("best") || lower.includes("play")) {
    return bestLine.explanation;
  }
  if (lower.includes("last") || lower.includes("wrong") || lower.includes("right") || lower.includes("good")) {
    if (!last) return "No move has been played yet. Start with a central pawn or develop a knight, then I can judge the move.";
    return `${last.color}'s last move ${last.played} was ${last.quality.toLowerCase()}. ${last.note}`;
  }
  if (lower.includes("summary") || lower.includes("review") || lower.includes("game")) {
    return summarizeGame(game, reviews);
  }
  if (lower.includes("fen")) return `Current FEN: ${game.fen()}`;
  if (lower.includes("pgn")) return game.pgn() || "No PGN yet because no moves have been played.";
  return `${describePosition(game)} I would look first at ${bestLine.san || "legal king safety moves"}. ${bestLine.explanation}`;
}

function summarizeGame(game: Chess, reviews: MoveReview[]) {
  if (reviews.length === 0) return "No moves to review yet.";
  const counts = reviews.reduce<Record<string, number>>((acc, review) => {
    acc[review.quality] = (acc[review.quality] || 0) + 1;
    return acc;
  }, {});
  const hardest = [...reviews].sort((a, b) => b.swing - a.swing)[0];
  const result = game.isGameOver() ? getGameStatus(game) : "Game is still active";
  return `${result}. Review: ${counts.Best || 0} best, ${counts.Good || 0} good, ${counts.Inaccuracy || 0} inaccuracies, ${counts.Mistake || 0} mistakes, ${counts.Blunder || 0} blunders. Biggest improvement: instead of ${hardest.played}, ${hardest.color} should consider ${hardest.best}.`;
}
