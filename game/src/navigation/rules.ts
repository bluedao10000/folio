// nav-gen.mjs translates these two-coordinate predicates into Blood.
// Keep coordinates fractional and compare boundaries before rounding.
export type Point = { x: number; y: number }

const NPC_HALF_WIDTH = 35
const NPC_HALF_HEIGHT = 21

export const COURT_LAMP: Point = { x: 1046, y: 535 }
const COURT_LAMP_HALF_WIDTH = 29
const COURT_LAMP_HALF_HEIGHT = 19

export function insideNpc(x: number, y: number): boolean {
  return Math.abs(y) < NPC_HALF_HEIGHT && Math.abs(x) < NPC_HALF_WIDTH
}

function outsideRpgBounds(x: number, y: number): boolean {
  return x < 27 || x > 1509 || y < 92 || y > 998
}

export function terrainLibrary(x: number, y: number): boolean {
  if (outsideRpgBounds(x, y)) return false
  if (y < 356 || x < 56 || x > 1472) return false
  if ((x < 194 && y < 596) || (x < 134 && y < 624)) return false
  if ((x > 1328 && y < 498) || (x > 1429 && y < 548)) return false
  if ((x < 136 && y > 759) || (x < 282 && y > 884)) return false
  if ((x > 1375 && y > 767) || (x > 1212 && y > 866)) return false
  return true
}

export function terrainHarbor(x: number, y: number): boolean {
  if (outsideRpgBounds(x, y)) return false
  if (y < 266 || (y < 307 && x > 245 && x < 418) || (y < 289 && Math.abs(x - 517) < 27)) return false
  if ((x < 247 && y < 462) || (x < 186 && y < 509) || (x < 80 && y < 548)) return false
  if ((x > 1331 && y < 388) || (x > 1280 && y > 402 && y < 494) || (x > 1390 && y < 537)) return false
  if (x > 1208 && x < 1318 && y < 307) return false
  if (y > 624 && (x < 123 + (y - 624) * 1.46 || x > 1465 - (y - 624) * 1.85)) return x > 597 && x < 852
  if (y > 850 && (x < 591 || x > 856)) return false
  // Stacks of cargo in the square.
  if (x > 565 && x < 703 && y > 475 && y < 566) return false
  if (x > 951 && x < 1061 && y > 596 && y < 683) return false
  return true
}

export function terrainAlley(x: number, y: number): boolean {
  if (outsideRpgBounds(x, y)) return false
  if (y < 382) return x > (y < 204 ? 603 : 549) && x < 982
  if (y > 662) return x > 551 && x < 968
  if ((x > 1380 && y > 590) || (x > 1138 && y > 638) || (x < 343 && y > 625)) return false
  return !(x > 645 && x < 738 && y > 465 && y < 567)
}

export function walkCourt(x: number, y: number): boolean {
  if (y < 397 || y > 955 || x < 148 || x > 1392) return false
  if (y > 685 && (x < 252 || x > 1290)) return false
  if (y > 834 && (x < 389 || x > 1165)) return false
  if (Math.abs(x - COURT_LAMP.x) < COURT_LAMP_HALF_WIDTH && Math.abs(y - COURT_LAMP.y) < COURT_LAMP_HALF_HEIGHT) {
    return false
  }
  return true
}
