const COLS = 10;
const ROWS = 20;
const BLOCK = 32;

const COLORS = {
  I: "#4fd6ff",
  J: "#4568ff",
  L: "#ff9b3d",
  O: "#ffd84d",
  S: "#43d690",
  T: "#b169ff",
  Z: "#ff5a6f",
  ghost: "rgba(255,255,255,0.22)",
  grid: "rgba(255,255,255,0.06)",
};

const SHAPES = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
};

const SCORE_TABLE = [0, 100, 300, 500, 800];

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const nextCanvas = document.getElementById("nextCanvas");
const nextCtx = nextCanvas.getContext("2d");
const holdCanvas = document.getElementById("holdCanvas");
const holdCtx = holdCanvas.getContext("2d");

const scoreEl = document.getElementById("score");
const linesEl = document.getElementById("lines");
const levelEl = document.getElementById("level");
const overlay = document.getElementById("overlay");
const overlayTag = document.getElementById("overlayTag");
const overlayTitle = document.getElementById("overlayTitle");
const overlayText = document.getElementById("overlayText");
const startButton = document.getElementById("startButton");

function createMatrix(rows, cols) {
  return Array.from({ length: rows }, () => Array(cols).fill(0));
}

function cloneMatrix(matrix) {
  return matrix.map((row) => [...row]);
}

function rotateMatrix(matrix) {
  return matrix[0].map((_, index) => matrix.map((row) => row[index]).reverse());
}

function createBag() {
  const pieces = ["I", "J", "L", "O", "S", "T", "Z"];
  for (let i = pieces.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
  }
  return pieces;
}

class TetrisGame {
  constructor() {
    this.board = createMatrix(ROWS, COLS);
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.dropCounter = 0;
    this.dropInterval = this.getDropInterval();
    this.lastTime = 0;
    this.running = false;
    this.paused = false;
    this.gameOver = false;
    this.queue = [];
    this.holdType = null;
    this.holdLocked = false;
    this.active = null;

    this.seedQueue();
    this.spawnPiece();
    this.updateHUD();
    this.draw();
    this.showOverlay("READY", "Neon Stack", "시작하려면 Enter 또는 버튼을 누르세요.", "게임 시작");
  }

  seedQueue() {
    while (this.queue.length < 5) {
      this.queue.push(...createBag());
    }
  }

  getDropInterval() {
    return Math.max(120, 900 - (this.level - 1) * 70);
  }

  createPiece(type) {
    const matrix = cloneMatrix(SHAPES[type]);
    const x = Math.floor((COLS - matrix[0].length) / 2);
    const y = -this.topPadding(matrix);
    return { type, matrix, x, y };
  }

  topPadding(matrix) {
    let emptyRows = 0;
    for (const row of matrix) {
      if (row.some(Boolean)) {
        break;
      }
      emptyRows += 1;
    }
    return emptyRows;
  }

  spawnPiece(fromHold = null) {
    this.seedQueue();
    const type = fromHold ?? this.queue.shift();
    this.active = this.createPiece(type);
    this.holdLocked = false;

    if (this.collides(this.active.matrix, this.active.x, this.active.y)) {
      this.finishGame();
    }
  }

  collides(matrix, offsetX, offsetY) {
    for (let y = 0; y < matrix.length; y += 1) {
      for (let x = 0; x < matrix[y].length; x += 1) {
        if (!matrix[y][x]) {
          continue;
        }

        const boardX = offsetX + x;
        const boardY = offsetY + y;

        if (boardX < 0 || boardX >= COLS || boardY >= ROWS) {
          return true;
        }

        if (boardY >= 0 && this.board[boardY][boardX]) {
          return true;
        }
      }
    }
    return false;
  }

  mergePiece() {
    const { matrix, x: pieceX, y: pieceY, type } = this.active;
    for (let y = 0; y < matrix.length; y += 1) {
      for (let x = 0; x < matrix[y].length; x += 1) {
        if (!matrix[y][x]) {
          continue;
        }
        const boardY = pieceY + y;
        if (boardY >= 0) {
          this.board[boardY][pieceX + x] = type;
        }
      }
    }
  }

  clearLines() {
    let cleared = 0;
    for (let y = ROWS - 1; y >= 0; y -= 1) {
      if (this.board[y].every(Boolean)) {
        this.board.splice(y, 1);
        this.board.unshift(Array(COLS).fill(0));
        cleared += 1;
        y += 1;
      }
    }

    if (cleared > 0) {
      this.lines += cleared;
      this.score += SCORE_TABLE[cleared] * this.level;
      this.level = Math.floor(this.lines / 10) + 1;
      this.dropInterval = this.getDropInterval();
      this.updateHUD();
    }
  }

  lockPiece() {
    this.mergePiece();
    this.clearLines();
    this.spawnPiece();
  }

  move(dx) {
    if (!this.running || this.paused || this.gameOver) {
      return;
    }
    if (!this.collides(this.active.matrix, this.active.x + dx, this.active.y)) {
      this.active.x += dx;
      this.draw();
    }
  }

  softDrop() {
    if (!this.running || this.paused || this.gameOver) {
      return;
    }

    if (!this.collides(this.active.matrix, this.active.x, this.active.y + 1)) {
      this.active.y += 1;
      this.score += 1;
      this.updateHUD();
    } else {
      this.lockPiece();
    }
    this.dropCounter = 0;
    this.draw();
  }

  hardDrop() {
    if (!this.running || this.paused || this.gameOver) {
      return;
    }

    let distance = 0;
    while (!this.collides(this.active.matrix, this.active.x, this.active.y + 1)) {
      this.active.y += 1;
      distance += 1;
    }
    this.score += distance * 2;
    this.updateHUD();
    this.lockPiece();
    this.draw();
  }

  rotate() {
    if (!this.running || this.paused || this.gameOver) {
      return;
    }

    const rotated = rotateMatrix(this.active.matrix);
    const kicks = [0, -1, 1, -2, 2];
    for (const kick of kicks) {
      if (!this.collides(rotated, this.active.x + kick, this.active.y)) {
        this.active.matrix = rotated;
        this.active.x += kick;
        this.draw();
        return;
      }
    }
  }

  hold() {
    if (!this.running || this.paused || this.gameOver || this.holdLocked) {
      return;
    }

    const currentType = this.active.type;
    if (this.holdType) {
      const swapType = this.holdType;
      this.holdType = currentType;
      this.spawnPiece(swapType);
    } else {
      this.holdType = currentType;
      this.spawnPiece();
    }

    this.holdLocked = true;
    this.draw();
  }

  togglePause() {
    if (this.gameOver || !this.running) {
      return;
    }
    this.paused = !this.paused;
    if (this.paused) {
      this.showOverlay("PAUSED", "잠시 멈춤", "다시 시작하려면 P 키나 버튼을 누르세요.", "계속하기");
    } else {
      this.hideOverlay();
      this.lastTime = performance.now();
    }
  }

  restart() {
    this.board = createMatrix(ROWS, COLS);
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.dropCounter = 0;
    this.dropInterval = this.getDropInterval();
    this.lastTime = 0;
    this.running = true;
    this.paused = false;
    this.gameOver = false;
    this.queue = [];
    this.holdType = null;
    this.holdLocked = false;
    this.seedQueue();
    this.spawnPiece();
    this.updateHUD();
    this.hideOverlay();
    this.draw();
  }

  finishGame() {
    this.running = false;
    this.gameOver = true;
    this.showOverlay("GAME OVER", "게임 종료", `점수 ${this.score}점, ${this.lines}줄 제거`, "다시 시작");
  }

  updateHUD() {
    scoreEl.textContent = String(this.score);
    linesEl.textContent = String(this.lines);
    levelEl.textContent = String(this.level);
  }

  showOverlay(tag, title, text, buttonText) {
    overlayTag.textContent = tag;
    overlayTitle.textContent = title;
    overlayText.textContent = text;
    startButton.textContent = buttonText;
    overlay.classList.remove("hidden");
  }

  hideOverlay() {
    overlay.classList.add("hidden");
  }

  getGhostY() {
    let ghostY = this.active.y;
    while (!this.collides(this.active.matrix, this.active.x, ghostY + 1)) {
      ghostY += 1;
    }
    return ghostY;
  }

  drawCell(targetCtx, x, y, color, size) {
    const radius = Math.max(4, size * 0.16);
    const px = x * size;
    const py = y * size;

    targetCtx.fillStyle = color;
    targetCtx.beginPath();
    targetCtx.roundRect(px + 1.5, py + 1.5, size - 3, size - 3, radius);
    targetCtx.fill();

    targetCtx.fillStyle = "rgba(255,255,255,0.22)";
    targetCtx.beginPath();
    targetCtx.roundRect(px + 4, py + 4, size - 10, Math.max(6, size * 0.18), radius / 1.4);
    targetCtx.fill();
  }

  drawMatrix(targetCtx, matrix, offsetX, offsetY, type, size) {
    matrix.forEach((row, y) => {
      row.forEach((value, x) => {
        if (value) {
          this.drawCell(targetCtx, offsetX + x, offsetY + y, COLORS[type], size);
        }
      });
    });
  }

  drawPreview(targetCtx, type) {
    const size = 24;
    targetCtx.clearRect(0, 0, 120, 120);
    if (!type) {
      return;
    }

    const matrix = SHAPES[type];
    const width = matrix[0].length * size;
    const height = matrix.length * size;
    const offsetX = Math.floor((120 - width) / (2 * size));
    const offsetY = Math.floor((120 - height) / (2 * size));

    this.drawMatrix(targetCtx, matrix, offsetX, offsetY, type, size);
  }

  drawBoard() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        ctx.strokeStyle = COLORS.grid;
        ctx.strokeRect(x * BLOCK + 0.5, y * BLOCK + 0.5, BLOCK, BLOCK);

        const cell = this.board[y][x];
        if (cell) {
          this.drawCell(ctx, x, y, COLORS[cell], BLOCK);
        }
      }
    }

    if (!this.active) {
      return;
    }

    const ghostY = this.getGhostY();
    this.active.matrix.forEach((row, y) => {
      row.forEach((value, x) => {
        if (value && ghostY + y >= 0) {
          this.drawCell(ctx, this.active.x + x, ghostY + y, COLORS.ghost, BLOCK);
        }
      });
    });

    this.drawMatrix(ctx, this.active.matrix, this.active.x, this.active.y, this.active.type, BLOCK);
  }

  draw() {
    this.drawBoard();
    this.drawPreview(nextCtx, this.queue[0]);
    this.drawPreview(holdCtx, this.holdType);
  }

  update(time = 0) {
    const delta = time - this.lastTime;
    this.lastTime = time;

    if (this.running && !this.paused && !this.gameOver) {
      this.dropCounter += delta;
      if (this.dropCounter >= this.dropInterval) {
        this.softDrop();
      } else {
        this.draw();
      }
    }

    requestAnimationFrame((nextTime) => this.update(nextTime));
  }
}

const game = new TetrisGame();
requestAnimationFrame((time) => game.update(time));

function beginOrResume() {
  if (game.gameOver || !game.running) {
    game.restart();
    return;
  }

  if (game.paused) {
    game.togglePause();
  }
}

document.addEventListener("keydown", (event) => {
  switch (event.code) {
    case "ArrowLeft":
      event.preventDefault();
      game.move(-1);
      break;
    case "ArrowRight":
      event.preventDefault();
      game.move(1);
      break;
    case "ArrowDown":
      event.preventDefault();
      game.softDrop();
      break;
    case "ArrowUp":
    case "KeyX":
      event.preventDefault();
      game.rotate();
      break;
    case "Space":
      event.preventDefault();
      game.hardDrop();
      break;
    case "KeyC":
      event.preventDefault();
      game.hold();
      break;
    case "KeyP":
      event.preventDefault();
      if (!game.gameOver && game.running) {
        game.togglePause();
      }
      break;
    case "Enter":
      event.preventDefault();
      beginOrResume();
      break;
    default:
      break;
  }
});

startButton.addEventListener("click", () => {
  beginOrResume();
});

document.querySelector(".touch-panel").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }

  const { action } = button.dataset;
  switch (action) {
    case "left":
      game.move(-1);
      break;
    case "right":
      game.move(1);
      break;
    case "rotate":
      game.rotate();
      break;
    case "down":
      game.softDrop();
      break;
    case "drop":
      game.hardDrop();
      break;
    case "hold":
      game.hold();
      break;
    case "pause":
      if (game.running && !game.gameOver) {
        game.togglePause();
      } else {
        beginOrResume();
      }
      break;
    default:
      break;
  }
});
