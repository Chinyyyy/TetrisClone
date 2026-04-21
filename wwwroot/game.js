window.setTetrisPlayerName = (name) => {
    window.tetrisPlayerName = name || "Guest";
};

window.initGame = () => {
    const canvas = document.querySelector(".play-canvas-frame #game") || document.getElementById("game");
    if (!canvas) {
        console.error("Canvas 'game' no encontrado");
        return;
    }
    
    const ctx = canvas.getContext("2d");
    
    const MULTIPLAYER_CONFIG = {
        maxPlayers: 99,
        garbageLines: [0, 1, 1, 2, 4],
        attackTable: {
            single: 0,
            double: 1,
            triple: 2,
            tetris: 4,
            tSpin: 2,
            tSpinMini: 1,
            perfectClear: 10
        }
    };

    let connection = null;
    let playerId = null;
    let lobbyId = null;
    let isMultiplayer = false;
    let players = new Map();
    let targetPlayerId = null;
    let targetMode = 'random';
    let badges = 0;
    let kos = 0;
    let alivePlayers = 0;
    let place = 0;
    
    let playersPanel = null;
    let targetSelector = null;
    
    function createMultiplayerUI() {
        const container = canvas.parentElement;
        
        playersPanel = document.createElement("div");
        playersPanel.id = "players-panel";
        playersPanel.style.cssText = `
            position: fixed;
            right: 10px;
            top: 10px;
            width: 200px;
            height: calc(100vh - 20px);
            overflow-y: auto;
            background: rgba(0,0,0,0.8);
            border-radius: 10px;
            padding: 10px;
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 5px;
            z-index: 50;
        `;
        
        targetSelector = document.createElement("div");
        targetSelector.style.cssText = `
            position: fixed;
            left: 50%;
            bottom: 20px;
            transform: translateX(-50%);
            display: flex;
            gap: 10px;
            background: rgba(0,0,0,0.8);
            padding: 10px;
            border-radius: 10px;
            z-index: 100;
        `;
        
        const modes = [
            { id: 'random', icon: '🎲', label: 'Random' },
            { id: 'attackers', icon: '⚔️', label: 'Attackers' },
            { id: 'badges', icon: '🏆', label: 'Badges' },
            { id: 'ko', icon: '💀', label: 'K.O.s' }
        ];
        
        modes.forEach(mode => {
            const btn = document.createElement("button");
            btn.className = `target-btn ${mode.id}`;
            btn.innerHTML = `${mode.icon}<br><small>${mode.label}</small>`;
            btn.style.cssText = `
                background: ${targetMode === mode.id ? '#e94560' : '#0f3460'};
                color: white;
                border: none;
                border-radius: 8px;
                padding: 8px 12px;
                cursor: pointer;
                font-size: 12px;
                text-align: center;
            `;
            btn.onclick = () => setTargetMode(mode.id);
            targetSelector.appendChild(btn);
        });
        
        document.body.appendChild(playersPanel);
        document.body.appendChild(targetSelector);
    }
    
    function setTargetMode(mode) {
        targetMode = mode;
        document.querySelectorAll('.target-btn').forEach(btn => {
            btn.style.background = btn.classList.contains(mode) ? '#e94560' : '#0f3460';
        });
        updateTarget();
    }
    
    function updateTarget() {
        if (!isMultiplayer || players.size === 0) return;
        
        const alive = Array.from(players.values()).filter(p => !p.gameOver);
        
        switch(targetMode) {
            case 'random':
                const random = alive[Math.floor(Math.random() * alive.length)];
                if (random) targetPlayerId = random.id;
                break;
            case 'attackers':
                const attackers = alive.filter(p => p.targetId === playerId);
                if (attackers.length > 0) {
                    targetPlayerId = attackers[Math.floor(Math.random() * attackers.length)].id;
                } else {
                    targetPlayerId = alive[Math.floor(Math.random() * alive.length)]?.id;
                }
                break;
            case 'badges':
                const withBadges = alive.sort((a, b) => b.badges - a.badges);
                targetPlayerId = withBadges[0]?.id;
                break;
            case 'ko':
                const nearDeath = alive.sort((a, b) => b.garbageQueue.length - a.garbageQueue.length);
                targetPlayerId = nearDeath[0]?.id;
                break;
        }
        
        document.querySelectorAll('.player-mini').forEach(el => {
            el.style.border = el.dataset.playerId === targetPlayerId ? '2px solid #e94560' : '1px solid #333';
        });
    }

    async function connectToLobby(lobby) {
        try {
            const signalRScript = document.createElement('script');
            signalRScript.src = 'https://cdnjs.cloudflare.com/ajax/libs/microsoft-signalr/6.0.1/signalr.min.js';
            document.head.appendChild(signalRScript);
            
            await new Promise((resolve, reject) => {
                signalRScript.onload = resolve;
                signalRScript.onerror = reject;
                setTimeout(reject, 5000);
            });
            
            connection = new signalR.HubConnectionBuilder()
                .withUrl("/gamehub")
                .withAutomaticReconnect()
                .build();
            
            connection.on("PlayerJoined", (player) => {
                players.set(player.id, {
                    ...player,
                    board: Array.from({ length: 20 }, () => Array(10).fill(0)),
                    garbageQueue: [],
                    gameOver: false
                });
                updatePlayersPanel();
            });
            
            connection.on("PlayerLeft", (id) => {
                players.delete(id);
                updatePlayersPanel();
            });
            
            connection.on("ReceiveAttack", (fromId, lines) => {
                addGarbageLines(lines);
                if (targetMode === 'attackers') {
                    targetPlayerId = fromId;
                }
            });
            
            connection.on("PlayerBoardUpdate", (id, board, garbage) => {
                const p = players.get(id);
                if (p) {
                    p.board = board;
                    p.garbageQueue = garbage;
                    updatePlayerMiniBoard(id);
                }
            });
            
            connection.on("PlayerKO", (id, playerPlace) => {
                const p = players.get(id);
                if (p) {
                    p.gameOver = true;
                    p.place = playerPlace;
                    if (id === playerId) {
                        handleLocalKO(playerPlace);
                    } else {
                        if (targetPlayerId === id) {
                            badges += Math.floor(p.badges / 2) + 1;
                            kos++;
                            updateStats();
                        }
                    }
                }
                updatePlayersPanel();
            });
            
            connection.on("GameStart", (id, allPlayers) => {
                playerId = id;
                isMultiplayer = true;
                alivePlayers = allPlayers.length;
                allPlayers.forEach(p => {
                    players.set(p.id, {
                        ...p,
                        board: Array.from({ length: 20 }, () => Array(10).fill(0)),
                        garbageQueue: [],
                        gameOver: false,
                        badges: 0
                    });
                });
                createMultiplayerUI();
                updatePlayersPanel();
                startGame();
            });
            
            await connection.start();
            lobbyId = lobby;
            await connection.invoke("JoinLobby", lobby);
            
        } catch (err) {
            console.error("Error conectando:", err);
            startGame();
        }
    }

    function addGarbageLines(count) {
        const hole = Math.floor(Math.random() * 10);
        for (let i = 0; i < count; i++) {
            const garbageLine = Array(10).fill("gray");
            garbageLine[hole] = 0;
            board.shift();
            board.push(garbageLine);
        }
    }

    function sendAttack(lines) {
        if (!isMultiplayer || !connection || !targetPlayerId) return;
        
        const multiplier = 1 + (Math.floor(badges / 4) * 0.25);
        const finalLines = Math.floor(lines * multiplier);
        
        connection.invoke("AttackPlayer", lobbyId, targetPlayerId, finalLines);
    }

    function updatePlayersPanel() {
        if (!playersPanel) return;
        
        playersPanel.innerHTML = '';
        
        const sorted = Array.from(players.values())
            .filter(p => !p.gameOver)
            .sort((a, b) => (b.badges || 0) - (a.badges || 0));
        
        sorted.forEach(p => {
            const mini = document.createElement("div");
            mini.className = "player-mini";
            mini.dataset.playerId = p.id;
            mini.style.cssText = `
                background: #0a0a0a;
                border-radius: 5px;
                padding: 5px;
                border: ${p.id === targetPlayerId ? '2px solid #e94560' : '1px solid #333'};
                cursor: pointer;
            `;
            
            const miniCanvas = document.createElement("canvas");
            miniCanvas.width = 60;
            miniCanvas.height = 120;
            miniCanvas.style.cssText = "width: 100%; display: block;";
            miniCanvas.id = `mini-${p.id}`;
            
            const name = document.createElement("div");
            name.textContent = p.name || `P${p.id?.substr(0,4)}`;
            name.style.cssText = "color: white; font-size: 10px; text-align: center; margin-top: 2px;";
            
            const stats = document.createElement("div");
            stats.innerHTML = `🏆${p.badges || 0} 💀${p.kos || 0}`;
            stats.style.cssText = "color: #aaa; font-size: 9px; text-align: center;";
            
            mini.appendChild(miniCanvas);
            mini.appendChild(name);
            mini.appendChild(stats);
            
            mini.onclick = () => {
                targetPlayerId = p.id;
                updatePlayersPanel();
            };
            
            playersPanel.appendChild(mini);
            updatePlayerMiniBoard(p.id);
        });
        
        if (place > 0) {
            const placeDiv = document.createElement("div");
            placeDiv.textContent = `Place: #${place}`;
            placeDiv.style.cssText = "color: #e94560; font-size: 14px; text-align: center; grid-column: 1/-1;";
            playersPanel.appendChild(placeDiv);
        }
    }

    function updatePlayerMiniBoard(id) {
        const p = players.get(id);
        if (!p) return;
        
        const miniCanvas = document.getElementById(`mini-${id}`);
        if (!miniCanvas) return;
        
        const mCtx = miniCanvas.getContext("2d");
        const mSize = 6;
        
        mCtx.clearRect(0, 0, miniCanvas.width, miniCanvas.height);
        
        let minY = 20;
        for (let y = 0; y < 20; y++) {
            if (p.board[y].some(c => c)) minY = Math.min(minY, y);
        }
        
        const visibleRows = Math.min(20, 20 - minY);
        const offsetY = 120 - (visibleRows * mSize);
        
        for (let y = minY; y < 20; y++) {
            for (let x = 0; x < 10; x++) {
                if (p.board[y][x]) {
                    mCtx.fillStyle = p.board[y][x] === "gray" ? "#555" : p.board[y][x];
                    mCtx.fillRect(x * mSize, offsetY + (y - minY) * mSize, mSize - 1, mSize - 1);
                }
            }
        }
        
        if (p.garbageQueue && p.garbageQueue.length > 0) {
            mCtx.fillStyle = "#ff0000";
            mCtx.fillRect(0, 0, miniCanvas.width, 3);
        }
    }

    function handleLocalKO(finalPlace) {
        gameOver = true;
        place = finalPlace;
        saveScore(score);
        
        if (connection) {
            connection.invoke("PlayerKilled", lobbyId, playerId, finalPlace);
        }
    }

    function updateStats() {
        const statsEl = document.getElementById("stats-display");
        if (statsEl) {
            statsEl.innerHTML = `🏆 ${badges} &nbsp; 💀 ${kos}`;
        }
    }

    let container = canvas.parentElement;
    if (!container || container.tagName === "BODY") {
        container = document.createElement("div");
        container.id = "tetris-wrapper";
        canvas.parentNode.insertBefore(container, canvas);
        container.appendChild(canvas);
    }
    
    container.style.cssText = "display:flex;justify-content:center;align-items:center;gap:20px;padding:20px;";
    
    const existingSidePanel = document.getElementById("side-panel");
    if (existingSidePanel) {
        existingSidePanel.remove();
    }

    const sidePanel = document.createElement("div");
    sidePanel.id = "side-panel";
    sidePanel.style.cssText = "display:flex;flex-direction:column;gap:15px;width:140px;";
    
    const scoreBox = document.createElement("div");
    scoreBox.style.cssText = "background:rgba(15,52,96,0.8);border-radius:10px;padding:15px;border:2px solid #0f3460;";
    scoreBox.innerHTML = '<h3 style="color:#e94560;font-size:14px;text-transform:uppercase;letter-spacing:1px;margin:0 0 10px 0;text-align:center;">Score</h3>';
    
    const scoreDisplay = document.createElement("div");
    scoreDisplay.id = "scoreDisplay";
    scoreDisplay.style.cssText = "color:#fff;font-size:28px;font-weight:bold;text-align:center;text-shadow:0 0 10px rgba(233,69,96,0.5);";
    scoreDisplay.textContent = "0";
    scoreBox.appendChild(scoreDisplay);
    
    const statsBox = document.createElement("div");
    statsBox.style.cssText = "background:rgba(15,52,96,0.8);border-radius:10px;padding:15px;border:2px solid #0f3460;";
    statsBox.innerHTML = '<h3 style="color:#e94560;font-size:14px;text-transform:uppercase;letter-spacing:1px;margin:0 0 10px 0;text-align:center;">Stats</h3>';
    
    const statsDisplay = document.createElement("div");
    statsDisplay.id = "stats-display";
    statsDisplay.style.cssText = "color:#fff;font-size:16px;text-align:center;";
    statsDisplay.innerHTML = "🏆 0 &nbsp; 💀 0";
    statsBox.appendChild(statsDisplay);
    
    const nextBox = document.createElement("div");
    nextBox.style.cssText = "background:rgba(15,52,96,0.8);border-radius:10px;padding:15px;border:2px solid #0f3460;";
    nextBox.innerHTML = '<h3 style="color:#e94560;font-size:14px;text-transform:uppercase;letter-spacing:1px;margin:0 0 10px 0;text-align:center;">Next</h3>';
    
    const nextPieceContainer = document.createElement("div");
    nextPieceContainer.style.cssText = "display:flex;justify-content:center;align-items:center;min-height:100px;";
    
    const nextCanvas = document.createElement("canvas");
    nextCanvas.id = "nextPiece";
    nextCanvas.width = 120;
    nextCanvas.height = 120;
    nextCanvas.style.cssText = "border-radius:5px;background:rgba(0,0,0,0.5);";
    
    nextPieceContainer.appendChild(nextCanvas);
    nextBox.appendChild(nextPieceContainer);
    
    const controlsInfo = document.createElement("div");
    controlsInfo.style.cssText = "color:#aaa;font-size:11px;text-align:center;line-height:1.6;background:rgba(0,0,0,0.3);padding:10px;border-radius:8px;";
    controlsInfo.innerHTML = '<span style="color:#e94560;font-weight:bold;">← →</span> Move<br><span style="color:#e94560;font-weight:bold;">↑</span> Rotate<br><span style="color:#e94560;font-weight:bold;">↓</span> Drop<br><span style="color:#e94560;font-weight:bold;">R</span> Restart';
    
    sidePanel.appendChild(scoreBox);
    sidePanel.appendChild(statsBox);
    sidePanel.appendChild(nextBox);
    sidePanel.appendChild(controlsInfo);
    
    canvas.insertAdjacentElement('afterend', sidePanel);
    canvas.style.cssText = "border:3px solid #0f3460;border-radius:8px;background:#0a0a0a;box-shadow:0 0 20px rgba(0,0,0,0.5);";
    
    const nextCtx = nextCanvas.getContext("2d");

    const COLS = 10;
    const ROWS = 20;
    const SIZE = 30;

    const PIECES = [
        { shape: [[0,1,0],[1,1,1]],         color: "purple"  },
        { shape: [[1,0],[1,0],[1,1]],        color: "orange"  },
        { shape: [[0,1],[0,1],[1,1]],        color: "blue"    },
        { shape: [[1,1],[1,1]],              color: "yellow"  },
        { shape: [[0,1,1],[1,1,0]],          color: "green"   },
        { shape: [[1,1,0],[0,1,1]],          color: "red"     },
        { shape: [[1,1,1,1]],               color: "cyan"    },
    ];

    let score = 0;
    let gameOver = false;
    let scoreSaved = false;
    let board = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    let piece;
    let nextPiece;
    let animFrameId = null;
    let combo = 0;
    let lastClearWasTSpin = false;

    function randomPiece() {
        const p = PIECES[Math.floor(Math.random() * PIECES.length)];
        return { shape: p.shape.map(row => [...row]), color: p.color };
    }

    function resetPiece() {
        if (!nextPiece) {
            nextPiece = randomPiece();
        }
        
        piece = {
            x: Math.floor(COLS / 2) - Math.floor(nextPiece.shape[0].length / 2),
            y: 0,
            shape: nextPiece.shape,
            color: nextPiece.color
        };
        
        nextPiece = randomPiece();
        drawNextPiece();

        if (collision()) {
            if (isMultiplayer) {
                handleLocalKO(alivePlayers);
            } else {
                gameOver = true;
            }
        }
    }

    function drawCell(context, x, y, color, cellSize = SIZE) {
        if (color) {
            context.fillStyle = color;
            context.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
            context.strokeStyle = "rgba(0,0,0,0.3)";
            context.strokeRect(x * cellSize, y * cellSize, cellSize, cellSize);
            context.fillStyle = "rgba(255,255,255,0.15)";
            context.fillRect(x * cellSize, y * cellSize, cellSize, cellSize * 0.3);
        }
    }

    function drawNextPiece() {
        nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
        
        if (!nextPiece) return;
        
        const cellSize = 25;
        const offsetX = (nextCanvas.width - nextPiece.shape[0].length * cellSize) / 2;
        const offsetY = (nextCanvas.height - nextPiece.shape.length * cellSize) / 2;
        
        nextCtx.save();
        nextCtx.translate(offsetX, offsetY);
        
        nextPiece.shape.forEach((row, dy) => {
            row.forEach((value, dx) => {
                if (value) {
                    drawCell(nextCtx, dx, dy, nextPiece.color, cellSize);
                }
            });
        });
        
        nextCtx.restore();
    }

    function drawBoard() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        ctx.strokeStyle = "rgba(255,255,255,0.05)";
        ctx.lineWidth = 1;
        for (let i = 0; i <= COLS; i++) {
            ctx.beginPath();
            ctx.moveTo(i * SIZE, 0);
            ctx.lineTo(i * SIZE, canvas.height);
            ctx.stroke();
        }
        for (let i = 0; i <= ROWS; i++) {
            ctx.beginPath();
            ctx.moveTo(0, i * SIZE);
            ctx.lineTo(canvas.width, i * SIZE);
            ctx.stroke();
        }

        board.forEach((row, y) => {
            row.forEach((value, x) => {
                if (value) drawCell(ctx, x, y, value);
            });
        });

        piece.shape.forEach((row, dy) => {
            row.forEach((value, dx) => {
                if (value) {
                    drawCell(ctx, piece.x + dx, piece.y + dy, piece.color);
                }
            });
        });
    }

    function updateScoreDisplay() {
        scoreDisplay.textContent = score;
    }

    function moveDown() {
        piece.y++;

        if (collision()) {
            piece.y--;
            merge();
            
            lastClearWasTSpin = false;
            
            const cleared = clearLines();
            
            if (cleared > 0) {
                combo++;
                let attackLines = 0;
                
                if (cleared === 4) {
                    attackLines = MULTIPLAYER_CONFIG.attackTable.tetris;
                } else if (lastClearWasTSpin) {
                    attackLines = MULTIPLAYER_CONFIG.attackTable.tSpin;
                } else {
                    attackLines = MULTIPLAYER_CONFIG.attackTable[['single', 'double', 'triple'][cleared - 1]];
                }
                
                if (combo > 1) {
                    attackLines += Math.floor(combo / 2);
                }
                
                if (attackLines > 0 && isMultiplayer) {
                    sendAttack(attackLines);
                }
            } else {
                combo = 0;
            }
            
            resetPiece();
        }
    }

    function rotate(matrix) {
        return matrix[0].map((_, i) =>
            matrix.map(row => row[i]).reverse()
        );
    }

    function collision() {
        return piece.shape.some((row, dy) => {
            return row.some((value, dx) => {
                if (!value) return false;

                let x = piece.x + dx;
                let y = piece.y + dy;

                if (x < 0 || x >= COLS) return true;
                if (y >= ROWS) return true;
                if (y >= 0 && board[y][x]) return true;

                return false;
            });
        });
    }

    function clearLines() {
        let linesCleared = 0;

        for (let y = ROWS - 1; y >= 0; y--) {
            if (board[y].every(cell => cell)) {
                board.splice(y, 1);
                board.unshift(Array(COLS).fill(0));
                linesCleared++;
                y++;
            }
        }

        if (linesCleared > 0) {
            const points = [0, 100, 300, 500, 800];
            score += points[Math.min(linesCleared, 4)];
            updateScoreDisplay();
            
            if (board.every(row => row.every(cell => !cell))) {
                if (isMultiplayer) {
                    sendAttack(MULTIPLAYER_CONFIG.attackTable.perfectClear);
                }
                score += 3000;
            }
        }
        
        return linesCleared;
    }

    function merge() {
        piece.shape.forEach((row, dy) => {
            row.forEach((value, dx) => {
                if (value) {
                    board[piece.y + dy][piece.x + dx] = piece.color;
                }
            });
        });
    }

    const playerName = window.tetrisPlayerName || "Guest";

    async function saveScore(finalScore) {
        try {
            await fetch("https://localhost:5079/api/scores", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    player: playerName,
                    points: finalScore,
                    badges: badges,
                    kos: kos,
                    place: place
                })
            });
            console.log("Score enviado:", finalScore);
        } catch (error) {
            console.error("Error enviando score:", error);
        }
    }

    document.addEventListener("keydown", (event) => {
        if (event.key.startsWith("Arrow")) {
            event.preventDefault();
        }

        if (["r", "R", "Enter"].includes(event.key)) {
            if (animFrameId !== null) {
                cancelAnimationFrame(animFrameId);
                animFrameId = null;
            }

            board = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
            score = 0;
            gameOver = false;
            scoreSaved = false;
            nextPiece = null;
            combo = 0;
            badges = 0;
            kos = 0;
            place = 0;
            players.clear();

            lastTime = 0;
            dropCounter = 0;

            updateScoreDisplay();
            updateStats();
            resetPiece();
            update();
            return;
        }

        if (gameOver) return;

        if (event.key === "ArrowLeft") {
            piece.x--;
            if (collision()) piece.x++;
        }

        if (event.key === "ArrowRight") {
            piece.x++;
            if (collision()) piece.x--;
        }

        if (event.key === "ArrowDown") {
            moveDown();
        }

        if (event.key === "ArrowUp") {
            const rotated = rotate(piece.shape);
            const prev = piece.shape;
            const prevX = piece.x;

            piece.shape = rotated;
            piece.x = Math.min(piece.x, COLS - piece.shape[0].length);
            
            if (collision()) {
                piece.x = prevX - 1;
                if (collision()) {
                    piece.x = prevX + 1;
                    if (collision()) {
                        piece.shape = prev;
                        piece.x = prevX;
                    }
                }
            }
        }
    });

    let lastTime = 0;
    let dropCounter = 0;
    let dropInterval = 500;

    function update(time = 0) {
        if (gameOver) {
            if (!scoreSaved) {
                saveScore(score);
                scoreSaved = true;
            }

            drawBoard();

            ctx.fillStyle = "rgba(0,0,0,0.8)";
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            ctx.fillStyle = "white";
            ctx.font = "bold 36px Arial";
            ctx.textAlign = "center";
            
            if (place > 0) {
                ctx.fillText(`#${place}`, canvas.width / 2, canvas.height / 2 - 40);
                ctx.font = "bold 24px Arial";
                ctx.fillText(place === 1 ? "WINNER!" : "GAME OVER", canvas.width / 2, canvas.height / 2);
            } else {
                ctx.fillText("GAME OVER", canvas.width / 2, canvas.height / 2 - 20);
            }

            ctx.font = "24px Arial";
            ctx.fillStyle = "#e94560";
            ctx.fillText(score.toString(), canvas.width / 2, canvas.height / 2 + 35);

            ctx.font = "14px Arial";
            ctx.fillStyle = "rgba(255,255,255,0.7)";
            ctx.fillText("Press R or Enter", canvas.width / 2, canvas.height / 2 + 70);

            ctx.textAlign = "left";
            return;
        }

        const deltaTime = time - lastTime;
        lastTime = time;

        dropInterval = Math.max(100, 500 - score * 0.5);

        dropCounter += deltaTime;

        if (dropCounter > dropInterval) {
            moveDown();
            dropCounter = 0;
        }

        drawBoard();
        
        if (isMultiplayer && connection && playerId) {
            if (Math.floor(time / 100) % 2 === 0) {
                connection.invoke("UpdateBoard", lobbyId, playerId, board, []);
            }
        }

        animFrameId = requestAnimationFrame(update);
    }

    function startGame() {
        nextPiece = randomPiece();
        resetPiece();
        updateScoreDisplay();
        update();
    }

    window.joinLobby = (lobbyCode) => {
        connectToLobby(lobbyCode);
    };

    startGame();
};
