// ai.js
// Steering AI: escape storms first, then chase nearest weaker country,
// flee nearest stronger one, else wander.

const AI_VISION_RADIUS = 1800; // larger map => larger vision range
const AI_BASE_SPEED = 90;
const AI_FLEE_SPEED_MULT = 1.3;
const AI_STORM_FLEE_SPEED_MULT = 1.6;
const AI_WANDER_STRENGTH = 0.4;

function updateAI(self, allCountries, dt, poisonZones) {
  // ---- storm avoidance takes top priority ----
  if (poisonZones && poisonZones.length) {
    let inside = null;
    let bestDist = Infinity;
    for (const zone of poisonZones) {
      const dx = self.x - zone.x;
      const dy = self.y - zone.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      // also consider zones we're approaching/near the edge of, with a
      // little buffer, so they start moving out before taking damage
      if (d < zone.radius + 150 && d < bestDist) {
        bestDist = d;
        inside = { zone, dx, dy, d };
      }
    }

    if (inside) {
      self.state = "fleeing-storm";
      let dirX, dirY;
      if (inside.d > 0.001) {
        dirX = inside.dx / inside.d;
        dirY = inside.dy / inside.d;
      } else {
        const angle = Math.random() * Math.PI * 2;
        dirX = Math.cos(angle);
        dirY = Math.sin(angle);
      }

      const speed = AI_BASE_SPEED * AI_STORM_FLEE_SPEED_MULT;
      self.vx = dirX * speed;
      self.vy = dirY * speed;
      return;
    }
  }

  let nearestThreat = null;
  let nearestThreatDist = Infinity;
  let nearestPrey = null;
  let nearestPreyDist = Infinity;

  for (const other of allCountries) {
    if (other === self || !other.alive) continue;
    const d = distance(self, other);
    if (d > AI_VISION_RADIUS) continue;

    if (other.radius > self.radius * 1.05) {
      if (d < nearestThreatDist) {
        nearestThreatDist = d;
        nearestThreat = other;
      }
    } else if (other.radius < self.radius * 0.95) {
      if (d < nearestPreyDist) {
        nearestPreyDist = d;
        nearestPrey = other;
      }
    }
  }

  let dirX = 0, dirY = 0;
  let speed = AI_BASE_SPEED;

  if (nearestThreat) {
    self.state = "fleeing";
    dirX = self.x - nearestThreat.x;
    dirY = self.y - nearestThreat.y;
    speed = AI_BASE_SPEED * AI_FLEE_SPEED_MULT;
  } else if (nearestPrey) {
    self.state = "aggressive";
    dirX = nearestPrey.x - self.x;
    dirY = nearestPrey.y - self.y;
  } else {
    self.state = "idle";
    self.wanderAngle += (Math.random() - 0.5) * AI_WANDER_STRENGTH;
    dirX = Math.cos(self.wanderAngle);
    dirY = Math.sin(self.wanderAngle);
    speed = AI_BASE_SPEED * 0.5;
  }

  const len = Math.sqrt(dirX * dirX + dirY * dirY);
  if (len > 0.001) {
    dirX /= len;
    dirY /= len;
  }

  const jitter = 0.15;
  dirX += (Math.random() - 0.5) * jitter;
  dirY += (Math.random() - 0.5) * jitter;

  self.vx = dirX * speed;
  self.vy = dirY * speed;
}
