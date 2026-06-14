// main.js
// World setup, camera, input, collisions, win/lose, minimap, UI,
// pause menu, bombs/poison zones, coin trail system, and shop.

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const minimap = document.getElementById("minimap");
const mctx = minimap.getContext("2d");

const WORLD = { width: 30000, height: 30000 };
const WORLD_CIRCLE = { cx: WORLD.width / 2, cy: WORLD.height / 2, radius: 14000 };
const GRID_SIZE = 250;

const PLAYER_BASE_SPEED = 220;

// ---- Bomb / poison config ----
const BOMB_FUSE = 10;
const BOMB_MIN_INTERVAL = 90;
const BOMB_MAX_INTERVAL = 150;
const POISON_RADIUS = 2200;
const POISON_DURATION = 18;
const POISON_DAMAGE_PER_SEC = 0.01;

// ---- GDP data (approximate, trillion USD) for coin rate ----
// Higher GDP = more coins dropped per second
const COUNTRY_GDP = {
  "United States": 25.5, "China": 17.7, "Japan": 4.2, "Germany": 4.1,
  "India": 3.4, "United Kingdom": 3.1, "France": 2.9, "Canada": 2.1,
  "Russia": 2.1, "Italy": 2.0, "South Korea": 1.7, "Australia": 1.7,
  "Brazil": 1.9, "Spain": 1.4, "Mexico": 1.3, "Indonesia": 1.3,
  "Netherlands": 1.0, "Saudi Arabia": 1.1, "Switzerland": 0.8, "Argentina": 0.6,
  "Sweden": 0.6, "Poland": 0.7, "Belgium": 0.6, "Norway": 0.6,
  "Israel": 0.52, "United Arab Emirates": 0.5, "Singapore": 0.47,
  "Austria": 0.47, "Ireland": 0.5, "Denmark": 0.4, "South Africa": 0.4,
  "Malaysia": 0.4, "Thailand": 0.5, "Philippines": 0.4, "Vietnam": 0.4,
  "Bangladesh": 0.46, "Egypt": 0.4, "Nigeria": 0.48, "Turkey": 0.9,
  "Ukraine": 0.16, "Pakistan": 0.37, "Iran": 0.37, "Czech Republic": 0.3,
  "Romania": 0.3, "Hungary": 0.2, "Chile": 0.3, "Colombia": 0.3,
  "Finland": 0.28, "Portugal": 0.25, "New Zealand": 0.25, "Greece": 0.22,
  "Qatar": 0.23, "Kuwait": 0.16, "Luxembourg": 0.09, "Kazakhstan": 0.22,
  "Slovakia": 0.13, "Croatia": 0.07, "Bulgaria": 0.09, "Uruguay": 0.08,
  "Costa Rica": 0.06, "Panama": 0.07, "Serbia": 0.06, "Kenya": 0.11,
  "Ghana": 0.08, "Ethiopia": 0.13, "Tanzania": 0.07, "Morocco": 0.14,
  "Algeria": 0.19, "Peru": 0.24, "Ecuador": 0.11, "Bolivia": 0.04,
  "Paraguay": 0.04, "Jamaica": 0.016, "Trinidad and Tobago": 0.02,
  "Bahrain": 0.04, "Oman": 0.11, "Jordan": 0.05
};

// Coin drop rate: coins per second based on GDP
function gdpCoinRate(name) {
  const gdp = COUNTRY_GDP[name] || 0.01;
  // Scale: USA (~25T) drops ~8 coins/s, tiny nations ~0.1/s
  return Math.max(0.1, Math.min(8, Math.sqrt(gdp) * 1.6));
}

let camera = null;
let countries = [];
let player = null;
let running = true;
let paused = false;
let lastTime = performance.now();
let particles = [];
let bombs = [];
let poisonZones = [];
let gameClock = 0;
let nextBombAt = 0;

// ---- Coin system ----
let coins = [];            // world coins available to pick up
let playerCoins = 0;       // player's currency
let coinSpawnTimers = {};  // per-country coin spawn timer

// ---- Shop boosts ----
// Permanent multiplier upgrades. Each purchase bumps the multiplier
// and increases the cost of the next purchase.
const boosts = {
  speed: { level: 1, mult: 1.0, nextMult: 1.1, cost: 50, costMult: 1.6 },
  size:  { level: 1, mult: 1.0, nextMult: 1.1, cost: 80, costMult: 1.6 },
};

// settings
let bgColorsOn = true;

// input state
let mouse = { x: 0, y: 0, active: false };
const keys = { w: false, a: false, s: false, d: false };

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  if (camera) camera.resize(canvas.width, canvas.height);
  minimap.width = 180;
  minimap.height = 180;
}
window.addEventListener("resize", resizeCanvas);

// ---- Setup ----
function spawnPosition() {
  const margin = 300;
  const maxR = WORLD_CIRCLE.radius - margin;
  const angle = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * maxR;
  return {
    x: WORLD_CIRCLE.cx + Math.cos(angle) * r,
    y: WORLD_CIRCLE.cy + Math.sin(angle) * r
  };
}

function scheduleNextBomb() {
  nextBombAt = gameClock + BOMB_MIN_INTERVAL + Math.random() * (BOMB_MAX_INTERVAL - BOMB_MIN_INTERVAL);
}

function initGame() {
  ensureAudioStarted();
  resizeCanvas();
  preloadFlags();
  countries = [];
  particles = [];
  bombs = [];
  poisonZones = [];
  coins = [];
  coinSpawnTimers = {};
  playerCoins = 0;
  boosts.speed.level = 1;
  boosts.speed.mult = 1.0;
  boosts.speed.nextMult = 1.1;
  boosts.speed.cost = 50;
  boosts.size.level = 1;
  boosts.size.mult = 1.0;
  boosts.size.nextMult = 1.1;
  boosts.size.cost = 80;
  gameClock = 0;
  running = true;
  paused = false;
  document.getElementById("endscreen").classList.add("hidden");
  document.getElementById("pause-toggle").textContent = "⏸ Pause";

  camera = new Camera(canvas.width, canvas.height);

  const playerData = COUNTRY_DATA.find(c => c[0] === "Israel");
  const ppos = spawnPosition();
  player = new Country(ppos.x, ppos.y, playerData[2], playerData[0], playerData[1], true);
  countries.push(player);
  camera.x = player.x;
  camera.y = player.y;

  for (const [name, flag, pop] of COUNTRY_DATA) {
    if (name === "Israel") continue;
    const pos = spawnPosition();
    countries.push(new Country(pos.x, pos.y, pop, name, flag));
  }

  scheduleNextBomb();
  updateShopButtons();

  lastTime = performance.now();
  requestAnimationFrame(gameLoop);
}

// ---- Input ----
canvas.addEventListener("mousemove", (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  mouse.active = true;
});
canvas.addEventListener("mouseleave", () => { mouse.active = false; });

window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k in keys) { keys[k] = true; mouse.active = false; }
  if (k === "p") togglePause();
});
window.addEventListener("keyup", (e) => {
  const k = e.key.toLowerCase();
  if (k in keys) keys[k] = false;
});

document.getElementById("restart").addEventListener("click", initGame);

// ---- Pause menu wiring ----
const pauseToggleBtn = document.getElementById("pause-toggle");
const pausePanel = document.getElementById("pause-panel");
const musicToggle = document.getElementById("music-toggle");
const musicVolume = document.getElementById("music-volume");
const sfxVolume = document.getElementById("sfx-volume");
const bgToggle = document.getElementById("bg-toggle");

function togglePause() {
  if (!running) return;
  paused = !paused;
  pauseToggleBtn.textContent = paused ? "▶ Resume" : "⏸ Pause";
  SoundManager.setPaused(paused);
}

pauseToggleBtn.addEventListener("click", () => {
  togglePause();
  pausePanel.classList.toggle("hidden");
  ensureAudioStarted();
});

musicToggle.addEventListener("change", () => {
  SoundManager.setMusicOn(musicToggle.checked);
});

musicVolume.addEventListener("input", () => {
  SoundManager.setMusicVolume(parseFloat(musicVolume.value));
});

sfxVolume.addEventListener("input", () => {
  SoundManager.setSfxVolume(parseFloat(sfxVolume.value));
});

bgToggle.addEventListener("change", () => {
  bgColorsOn = bgToggle.checked;
});

// ---- Shop ----
document.getElementById("buy-speed").addEventListener("click", () => {
  if (playerCoins >= boosts.speed.cost) {
    playerCoins -= boosts.speed.cost;
    boosts.speed.mult = boosts.speed.nextMult;
    boosts.speed.nextMult = Math.round((boosts.speed.nextMult + 0.1) * 100) / 100;
    boosts.speed.cost = Math.round(boosts.speed.cost * boosts.speed.costMult);
    boosts.speed.level++;
    updateShopButtons();
  }
});

document.getElementById("buy-size").addEventListener("click", () => {
  if (playerCoins >= boosts.size.cost) {
    playerCoins -= boosts.size.cost;
    boosts.size.mult = boosts.size.nextMult;
    boosts.size.nextMult = Math.round((boosts.size.nextMult + 0.1) * 100) / 100;
    boosts.size.cost = Math.round(boosts.size.cost * boosts.size.costMult);
    boosts.size.level++;
    if (player && player.alive) {
      player.targetRadius = populationToRadius(player.population) * boosts.size.mult;
    }
    updateShopButtons();
  }
});

document.getElementById("buy-pop").addEventListener("click", () => {
  const cost = 120;
  if (playerCoins >= cost && player && player.alive) {
    playerCoins -= cost;
    const bonus = player.population * 0.10;
    player.targetPopulation = player.population + bonus;
    player.targetRadius = populationToRadius(player.targetPopulation);
    updateShopButtons();
  }
});

function updateShopButtons() {
  const speedBtn = document.getElementById("buy-speed");
  const sizeBtn = document.getElementById("buy-size");
  speedBtn.textContent = `${boosts.speed.cost}🪙`;
  sizeBtn.textContent = `${boosts.size.cost}🪙`;
  speedBtn.disabled = playerCoins < boosts.speed.cost;
  sizeBtn.disabled  = playerCoins < boosts.size.cost;
  document.getElementById("buy-pop").disabled   = playerCoins < 120;
}

let audioStarted = false;
function ensureAudioStarted() {
  if (audioStarted) return;
  audioStarted = true;
  SoundManager.init();
  SoundManager.ensureContext();
  SoundManager.setMusicOn(musicToggle.checked);
  SoundManager.setMusicVolume(parseFloat(musicVolume.value));
  SoundManager.setSfxVolume(parseFloat(sfxVolume.value));
  SoundManager.startMusic();
}
window.addEventListener("keydown", ensureAudioStarted, { once: true });
window.addEventListener("mousedown", ensureAudioStarted, { once: true });
window.addEventListener("touchstart", ensureAudioStarted, { once: true });

// ---- Drawing helpers ----
function drawGrid() {
  ctx.strokeStyle = "#dde6ee";
  ctx.lineWidth = 1;

  const viewWorldW = camera.viewWidth / camera.zoom;
  const viewWorldH = camera.viewHeight / camera.zoom;

  const startWorldX = camera.x - viewWorldW / 2;
  const startWorldY = camera.y - viewWorldH / 2;

  const firstLineX = Math.floor(startWorldX / GRID_SIZE) * GRID_SIZE;
  const firstLineY = Math.floor(startWorldY / GRID_SIZE) * GRID_SIZE;

  for (let wx = firstLineX; wx < startWorldX + viewWorldW + GRID_SIZE; wx += GRID_SIZE) {
    const screen = camera.worldToScreen(wx, 0);
    ctx.beginPath();
    ctx.moveTo(screen.x, 0);
    ctx.lineTo(screen.x, camera.viewHeight);
    ctx.stroke();
  }
  for (let wy = firstLineY; wy < startWorldY + viewWorldH + GRID_SIZE; wy += GRID_SIZE) {
    const screen = camera.worldToScreen(0, wy);
    ctx.beginPath();
    ctx.moveTo(0, screen.y);
    ctx.lineTo(camera.viewWidth, screen.y);
    ctx.stroke();
  }
}

function drawWorld() {
  ctx.fillStyle = bgColorsOn ? "#0b1622" : "#cfcfcf";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const center = camera.worldToScreen(WORLD_CIRCLE.cx, WORLD_CIRCLE.cy);
  const r = WORLD_CIRCLE.radius * camera.zoom;

  ctx.save();
  ctx.beginPath();
  ctx.arc(center.x, center.y, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = bgColorsOn ? "#eef3f7" : "#f5f5f5";
  ctx.fill();
  ctx.clip();

  if (bgColorsOn) drawGrid();

  ctx.restore();

  ctx.beginPath();
  ctx.arc(center.x, center.y, r, 0, Math.PI * 2);
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#b0bec5";
  ctx.stroke();
}

function spawnParticles(x, y, color, count = 14) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 60 + Math.random() * 120;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.6,
      maxLife: 0.6,
      color
    });
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function drawParticles() {
  for (const p of particles) {
    const screen = camera.worldToScreen(p.x, p.y);
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, 3 * camera.zoom, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.globalAlpha = alpha;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

// ---- Coin trail system ----
const COIN_PICKUP_RADIUS = 60; // world units, how close player must be
const MAX_COINS = 800; // cap to avoid performance issues

function updateCoinTrails(dt) {
  // Only the player generates coins — from their own circle
  if (!player || !player.alive) return;

  const c = player;
  if (!coinSpawnTimers[c.name]) coinSpawnTimers[c.name] = 0;
  coinSpawnTimers[c.name] += dt;

  const rate = gdpCoinRate(c.name);
  const interval = 1 / rate;

  while (coinSpawnTimers[c.name] >= interval && coins.length < MAX_COINS) {
    coinSpawnTimers[c.name] -= interval;
    const jitter = c.radius * 0.8;
    coins.push({
      x: c.x + (Math.random() - 0.5) * jitter,
      y: c.y + (Math.random() - 0.5) * jitter,
      vx: (Math.random() - 0.5) * 30,
      vy: (Math.random() - 0.5) * 30,
      life: 6 + Math.random() * 4,
      maxLife: 10,
      wobble: Math.random() * Math.PI * 2,
      value: 1
    });
  }
  if (coins.length >= MAX_COINS) coinSpawnTimers[c.name] = 0;

  // Update coin physics
  for (let i = coins.length - 1; i >= 0; i--) {
    const coin = coins[i];
    coin.x += coin.vx * dt;
    coin.y += coin.vy * dt;
    coin.vx *= (1 - 2 * dt);
    coin.vy *= (1 - 2 * dt);
    coin.wobble += dt * 3;
    coin.life -= dt;
    if (coin.life <= 0) coins.splice(i, 1);
  }
}

function collectCoins() {
  if (!player || !player.alive) return;
  const pr = COIN_PICKUP_RADIUS + player.radius * 0.5;
  for (let i = coins.length - 1; i >= 0; i--) {
    const coin = coins[i];
    const dx = coin.x - player.x;
    const dy = coin.y - player.y;
    if (dx * dx + dy * dy < pr * pr) {
      playerCoins += coin.value;
      coins.splice(i, 1);
    }
  }
}

function drawCoins() {
  for (const coin of coins) {
    const screen = camera.worldToScreen(coin.x, coin.y);
    // cull off-screen
    if (screen.x < -20 || screen.x > camera.viewWidth + 20 ||
        screen.y < -20 || screen.y > camera.viewHeight + 20) continue;

    const alpha = Math.min(1, coin.life / 2); // fade out at end of life
    const scale = 0.85 + Math.sin(coin.wobble) * 0.12;
    const r = 6 * scale * camera.zoom;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Gold coin body
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, r, 0, Math.PI * 2);
    ctx.fillStyle = "#FFD700";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#B8860B";
    ctx.stroke();

    // $ sign inside
    ctx.fillStyle = "#B8860B";
    ctx.font = `bold ${Math.max(6, r * 1.1)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("¢", screen.x, screen.y + 0.5);

    ctx.restore();
  }
}

// ---- Boost update ----
function updateBoosts() {
  // Permanent multiplier upgrades - keep player's target radius in sync
  // with current population and size multiplier each frame.
  if (player && player.alive) {
    player.targetRadius = populationToRadius(player.population) * boosts.size.mult;
  }
}

function getPlayerSpeed() {
  return PLAYER_BASE_SPEED * boosts.speed.mult;
}

// ---- Bombs & poison zones ----
function spawnBomb() {
  const pos = spawnPosition();
  bombs.push({ x: pos.x, y: pos.y, placedAt: gameClock, exploded: false });
}

function updateBombs(dt) {
  if (gameClock >= nextBombAt) {
    spawnBomb();
    scheduleNextBomb();
  }

  for (const bomb of bombs) {
    if (bomb.exploded) continue;
    if (gameClock - bomb.placedAt >= BOMB_FUSE) {
      bomb.exploded = true;
      poisonZones.push({
        x: bomb.x,
        y: bomb.y,
        radius: POISON_RADIUS,
        expiresAt: gameClock + POISON_DURATION
      });
      spawnParticles(bomb.x, bomb.y, "#ff5252", 40);
    }
  }

  bombs = bombs.filter(b => !b.exploded);
  poisonZones = poisonZones.filter(z => z.expiresAt > gameClock);
}

function applyPoisonDamage(dt) {
  if (poisonZones.length === 0) return;

  for (const c of countries) {
    if (!c.alive) continue;
    for (const zone of poisonZones) {
      const dx = c.x - zone.x;
      const dy = c.y - zone.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < zone.radius) {
        const fraction = POISON_DAMAGE_PER_SEC * dt;
        c.takeDamage(fraction);

        if (!c.alive) {
          spawnParticles(c.x, c.y, "#76ff03", 16);
          if (c === player) {
            handlePoisonDeath();
          }
        }
        break;
      }
    }
  }
}

function drawBombsAndPoison() {
  for (const zone of poisonZones) {
    const screen = camera.worldToScreen(zone.x, zone.y);
    const r = zone.radius * camera.zoom;
    const alpha = 0.18 + 0.07 * Math.sin(gameClock * 4);
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(118, 255, 3, ${Math.max(0.08, alpha)})`;
    ctx.fill();
    ctx.strokeStyle = "rgba(76, 175, 0, 0.6)";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "rgba(40,80,0,0.8)";
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("TOXIC ZONE", screen.x, screen.y - r * 0.4);
  }

  for (const bomb of bombs) {
    const screen = camera.worldToScreen(bomb.x, bomb.y);
    const elapsed = gameClock - bomb.placedAt;
    const frac = Math.min(1, elapsed / BOMB_FUSE);

    ctx.beginPath();
    ctx.arc(screen.x, screen.y, 16 * camera.zoom, 0, Math.PI * 2);
    ctx.fillStyle = "#212121";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(screen.x, screen.y, 20 * camera.zoom, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.strokeStyle = "#ff1744";
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = "#fff";
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(Math.ceil(BOMB_FUSE - elapsed).toString(), screen.x, screen.y);

    const pulse = 0.05 + 0.03 * Math.sin(gameClock * 6);
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, POISON_RADIUS * camera.zoom, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 23, 68, ${pulse + 0.1})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

// ---- Minimap ----
function drawMinimap() {
  mctx.clearRect(0, 0, minimap.width, minimap.height);
  mctx.fillStyle = bgColorsOn ? "#f5f8fb" : "#eee";
  mctx.fillRect(0, 0, minimap.width, minimap.height);

  const sx = minimap.width / WORLD.width;
  const sy = minimap.height / WORLD.height;

  mctx.beginPath();
  mctx.arc(WORLD_CIRCLE.cx * sx, WORLD_CIRCLE.cy * sy, WORLD_CIRCLE.radius * sx, 0, Math.PI * 2);
  mctx.strokeStyle = "#ccc";
  mctx.stroke();

  for (const zone of poisonZones) {
    mctx.beginPath();
    mctx.arc(zone.x * sx, zone.y * sy, zone.radius * sx, 0, Math.PI * 2);
    mctx.fillStyle = "rgba(118,255,3,0.35)";
    mctx.fill();
  }

  for (const bomb of bombs) {
    mctx.beginPath();
    mctx.arc(bomb.x * sx, bomb.y * sy, 3, 0, Math.PI * 2);
    mctx.fillStyle = "#ff1744";
    mctx.fill();
  }

  for (const c of countries) {
    if (!c.alive) continue;
    mctx.beginPath();
    mctx.arc(c.x * sx, c.y * sy, c.isPlayer ? 3 : 2, 0, Math.PI * 2);
    mctx.fillStyle = c.isPlayer ? "#3a7bd5" : "#999";
    mctx.fill();
  }

  const vx = (camera.x - camera.viewWidth / 2) * sx;
  const vy = (camera.y - camera.viewHeight / 2) * sy;
  const vw = camera.viewWidth * sx;
  const vh = camera.viewHeight * sy;
  mctx.strokeStyle = "#3a7bd5";
  mctx.lineWidth = 1;
  mctx.strokeRect(vx, vy, vw, vh);
}

// ---- Collision resolution ----
function resolveCollisions() {
  for (let i = 0; i < countries.length; i++) {
    const a = countries[i];
    if (!a.alive) continue;

    for (let j = 0; j < countries.length; j++) {
      if (i === j) continue;
      const b = countries[j];
      if (!b.alive) continue;

      const aEffR = a.isPlayer ? a.radius * boosts.size.mult : a.radius;
      const bEffR = b.isPlayer ? b.radius * boosts.size.mult : b.radius;

      if (circlesCollide(a, b) && aEffR > bEffR) {
        spawnParticles(b.x, b.y, b.color);

        const dx = b.x - player.x;
        const dy = b.y - player.y;
        const distToPlayer = Math.sqrt(dx * dx + dy * dy);

        SoundManager.speak(a.name, false, distToPlayer);
        SoundManager.speak(b.name, true, distToPlayer);
        a.absorb(b);

        if (b === player) {
          handleLose(a);
        }
      }
    }
  }

  countries = countries.filter(c => c.alive);

  if (running && countries.length === 1 && countries[0] === player) {
    handleWin();
  }
}

function handleWin() {
  running = false;
  document.getElementById("end-title").textContent = "You conquered the world!";
  document.getElementById("end-stats").textContent =
    `Final population: ${formatPopulation(player.population)} | Coins collected: ${playerCoins}`;
  document.getElementById("endscreen").classList.remove("hidden");
}

function handleLose(absorber) {
  running = false;
  document.getElementById("end-title").textContent = "Your country was eliminated";
  document.getElementById("end-stats").textContent =
    `${player.name} was absorbed by ${absorber.name}. Final population: ${formatPopulation(player.population)} | Coins: ${playerCoins}`;
  document.getElementById("endscreen").classList.remove("hidden");
}

function handlePoisonDeath() {
  if (!running) return;
  running = false;
  document.getElementById("end-title").textContent = "Your country was wiped out";
  document.getElementById("end-stats").textContent =
    `${player.name} succumbed to the toxic blast zone. Coins collected: ${playerCoins}`;
  document.getElementById("endscreen").classList.remove("hidden");
}

// ---- UI ----
function updateHUD() {
  document.getElementById("player-name").textContent = `${player.flag} ${player.name}`;
  document.getElementById("pop").textContent = formatPopulation(player.population);
  document.getElementById("count").textContent = countries.length;
  document.getElementById("coins").textContent = playerCoins;

  // Boost indicators
  const indicators = [];
  if (boosts.speed.mult > 1) {
    indicators.push(`⚡ Speed x${boosts.speed.mult.toFixed(1)}`);
  }
  if (boosts.size.mult > 1) {
    indicators.push(`🔵 Size x${boosts.size.mult.toFixed(1)}`);
  }
  document.getElementById("boost-indicators").textContent = indicators.join("  ");

  updateShopButtons();
}

// ---- Main loop ----
function gameLoop(now) {
  let dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (running && !paused) {
    gameClock += dt;

    updateBoosts();

    // player movement
    if (player.alive) {
      let dirX = 0, dirY = 0;

      if (keys.w || keys.a || keys.s || keys.d) {
        if (keys.w) dirY -= 1;
        if (keys.s) dirY += 1;
        if (keys.a) dirX -= 1;
        if (keys.d) dirX += 1;
      } else if (mouse.active) {
        const screenCenter = { x: camera.viewWidth / 2, y: camera.viewHeight / 2 };
        dirX = mouse.x - screenCenter.x;
        dirY = mouse.y - screenCenter.y;
      }

      const len = Math.sqrt(dirX * dirX + dirY * dirY);
      if (len > 2) {
        player.vx = (dirX / len) * getPlayerSpeed();
        player.vy = (dirY / len) * getPlayerSpeed();
      } else {
        player.vx = 0;
        player.vy = 0;
      }

      // (size multiplier applied continuously in updateBoosts)
    }

    // AI
    for (const c of countries) {
      if (c.isPlayer) continue;
      updateAI(c, countries, dt, poisonZones);
    }

    // move + grow
    for (const c of countries) {
      c.move(WORLD_CIRCLE, dt);
      c.updateGrowth();
    }

    resolveCollisions();
    updateBombs(dt);
    applyPoisonDamage(dt);
    updateParticles(dt);
    updateCoinTrails(dt);
    collectCoins();

    if (player.alive) {
      camera.follow(player.x, player.y);
      camera.setZoomForRadius(player.radius);
    }
    camera.updateZoom();
  }

  // ---- render ----
  drawWorld();

  drawCoins();

  for (const c of countries) c.draw(ctx, camera);
  drawBombsAndPoison();
  drawParticles();

  drawMinimap();
  updateHUD();

  if (paused) {
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 32px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Paused", canvas.width / 2, canvas.height / 2);
  }

  requestAnimationFrame(gameLoop);
}

initGame();
