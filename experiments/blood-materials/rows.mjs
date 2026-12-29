// agy's fused five-row kernel. Consume band and roughness before replacing each column.
const S2_ICE = .072 * .072;
const S2_GLOSS = .088 * .088;
const S2_RAY_A = .034 * .034;
const S2_RAY_R = .055 * .055;
const S2_TICK_A = .3 * .3;
const S2_TICK_R = .009 * .009;
const S2_R1 = .0016 * .0016;
const S2_R2 = .0012 * .0012;
const S2_R3 = .00095 * .00095;
const EXP_MIN = -746;

function noise(tile, x, y) {
  const u = Math.floor(x);
  const v = Math.floor(y);
  const fx = x - u;
  const fy = y - v;
  const a = fx * fx * (3 - 2 * fx);
  const b = fy * fy * (3 - 2 * fy);
  const x0 = u & 255;
  const x1 = (u + 1) & 255;
  const y0 = (v & 255) << 8;
  const y1 = ((v + 1) & 255) << 8;
  const t00 = tile[y0 | x0];
  const t10 = tile[y0 | x1];
  const t01 = tile[y1 | x0];
  const t11 = tile[y1 | x1];
  const m0 = t00 + (t10 - t00) * a;
  const m1 = t01 + (t11 - t01) * a;
  return m0 + (m1 - m0) * b;
}

function fillHeightRow(N, row, tile, C, S, spin, freq, scratch, hOff, s) {
  const v = (row + .5) / N - .5;
  const vS = v * S;
  const vC = v * C;
  for (let col = 0; col < N; col++) {
    const u = (col + .5) / N - .5;
    const x = u * C - vS;
    const y = u * S + vC;
    const warp = .29 * noise(tile, x * 3.8, y * 3.8) + .055 * noise(tile, y * 13, x * 11) + .01 * noise(tile, x * 31, y * 42);
    const w = freq * (y + warp + .12 * Math.sin(5 * x + spin));
    const grain = noise(tile, x * 43, y * 64);
    const ix = Math.sin(w * .41 + .5);
    const ice = Math.exp(-ix * ix / S2_ICE);
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    scratch[hOff + col] = Math.cos(w * .35) * 2.1 + .42 * Math.sin(w) + .26 * ice + grain * .24 + (s / 4294967296) * .017;
  }
  return s;
}

function fillFullRow(N, row, tile, C, S, spin, freq, glossBase, scratch, hOff, bandOff, roughOff, s) {
  const v = (row + .5) / N - .5;
  const vS = v * S;
  const vC = v * C;
  for (let col = 0; col < N; col++) {
    const u = (col + .5) / N - .5;
    const x = u * C - vS;
    const y = u * S + vC;
    const warp = .29 * noise(tile, x * 3.8, y * 3.8) + .055 * noise(tile, y * 13, x * 11) + .01 * noise(tile, x * 31, y * 42);
    const w = freq * (y + warp + .12 * Math.sin(5 * x + spin));
    const grain = noise(tile, x * 43, y * 64);
    const ix = Math.sin(w * .41 + .5);
    const ice = Math.exp(-ix * ix / S2_ICE);
    const sinW = Math.sin(w);
    scratch[bandOff + col] = .17 * sinW + .12 * Math.cos(w * .32) + .06 * Math.sin(w * 3) + .53 * ice + .065 * grain;
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    scratch[hOff + col] = Math.cos(w * .35) * 2.1 + .42 * sinW + .26 * ice + grain * .24 + (s / 4294967296) * .017;
    scratch[roughOff + col] = glossBase * (1 + grain * .64);
  }
  return s;
}

export function rows(N, start, end, tile, spin, style, rgb, scratch, state) {
  if (start >= end) return rgb;
  let s = state >>> 0;
  const C = Math.cos(spin);
  const S = Math.sin(spin);
  const freq = style.frequency;
  const glossBase = style.gloss;
  const body0 = style.body[0], body1 = style.body[1], body2 = style.body[2];
  const glint0 = style.glint[0], glint1 = style.glint[1], glint2 = style.glint[2];
  const lastRow = N - 1;
  const lastCol = N - 1;

  let hPrevOff = 0;
  let hCurrOff = N;
  let hNextOff = N * 2;
  const bandOff = N * 3;
  const roughOff = N * 4;

  if (start > 0) {
    if (start < lastRow) {
      s = fillHeightRow(N, start - 1, tile, C, S, spin, freq, scratch, hPrevOff, s);
    } else {
      for (let col = 0; col < N; col++) s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    }
  }
  s = fillFullRow(N, start, tile, C, S, spin, freq, glossBase, scratch, hCurrOff, bandOff, roughOff, s);

  for (let r = start; r < end; r++) {
    const y = (r + .5) / N - .5;
    const y2 = y * y;
    const isBorderY = r === 0 || r === lastRow;
    const needNextFull = r < lastRow && r + 1 < end;
    const needNextH = needNextFull || (r < lastRow && r > 0);
    const vNext = needNextH ? ((r + 1) + .5) / N - .5 : 0;
    const vNextS = vNext * S;
    const vNextC = vNext * C;
    let outIdx = r * N * 3;

    for (let col = 0; col < N; col++) {
      const u = (col + .5) / N - .5;
      const b = scratch[bandOff + col];
      const rg = scratch[roughOff + col];
      let hN = 0;

      if (needNextH) {
        const fx = u * C - vNextS;
        const fy = u * S + vNextC;
        const warp = .29 * noise(tile, fx * 3.8, fy * 3.8) + .055 * noise(tile, fy * 13, fx * 11) + .01 * noise(tile, fx * 31, fy * 42);
        const w = freq * (fy + warp + .12 * Math.sin(5 * fx + spin));
        const grain = noise(tile, fx * 43, fy * 64);
        const ix = Math.sin(w * .41 + .5);
        const ice = Math.exp(-ix * ix / S2_ICE);
        const sinW = Math.sin(w);
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        hN = Math.fround(Math.cos(w * .35) * 2.1 + .42 * sinW + .26 * ice + grain * .24 + (s / 4294967296) * .017);
        if (needNextFull) {
          scratch[hNextOff + col] = hN;
          scratch[bandOff + col] = .17 * sinW + .12 * Math.cos(w * .32) + .06 * Math.sin(w * 3) + .53 * ice + .065 * grain;
          scratch[roughOff + col] = glossBase * (1 + grain * .64);
        }
      }

      const rad = Math.sqrt(u * u + y2);
      const a = Math.atan2(y, u);
      const nx = col === 0 || col === lastCol ? 0 : (scratch[hCurrOff + col - 1] - scratch[hCurrOff + col + 1]) * 1.8;
      const ny = isBorderY ? 0 : (scratch[hPrevOff + col] - hN) * 1.8;
      const invLen = 1 / Math.sqrt(1 + nx * nx + ny * ny);
      const dRaw = (.768 - .4 * nx - .5 * ny) * invLen;
      const diffuse = dRaw <= 0 ? 0 : dRaw >= 1 ? 1 : dRaw;
      const sRaw = (.94 - .213 * nx - .266 * ny) * invLen;
      const spec = Math.pow(sRaw <= 0 ? 0 : sRaw >= 1 ? 1 : sRaw, rg);
      const vRaw = (rad - .15) / .55;
      const vt = vRaw <= 0 ? 0 : vRaw >= 1 ? 1 : vRaw;
      const vignette = 1 - vt * vt * (3 - 2 * vt);
      const light = (.57 + .28 * diffuse + .56 * b) * (.44 + .56 * vignette);
      const drGloss = rad - .326;
      const gloss = (.30 * spec + .12 * Math.exp(-drGloss * drGloss / S2_GLOSS) + .045 * Math.cos(a * 4 - spin)) * vignette;

      const radial = Math.abs(Math.sin(a * 4));
      const eRayA = -radial * radial / S2_RAY_A;
      let ray = 0;
      if (eRayA > EXP_MIN) {
        const drRay = rad - .397;
        ray = Math.exp(eRayA) * Math.exp(-drRay * drRay / S2_RAY_R);
      }
      const drTick = rad - .418;
      const eTickR = -drTick * drTick / S2_TICK_R;
      let tick = 0;
      if (eTickR > EXP_MIN) {
        const sa48 = Math.sin(a * 48);
        tick = Math.exp(-sa48 * sa48 / S2_TICK_A) * Math.exp(eTickR);
      }
      const dr1 = rad - .394, e1 = -dr1 * dr1 / S2_R1;
      const dr2 = rad - .432, e2 = -dr2 * dr2 / S2_R2;
      const dr3 = rad - .314, e3 = -dr3 * dr3 / S2_R3;
      const ring = (e1 > EXP_MIN ? .56 * Math.exp(e1) : 0)
        + (e2 > EXP_MIN ? .49 * Math.exp(e2) : 0)
        + (e3 > EXP_MIN ? .26 * Math.exp(e3) : 0);
      const starRaw = 1.4 - 60 * Math.abs(rad - .395) - 10 * radial;
      const star = starRaw <= 0 ? 0 : starRaw >= 1 ? 1 : starRaw;
      const inlayRaw = ring + .51 * tick + .34 * ray + .87 * star;
      const inlay = inlayRaw <= 0 ? 0 : inlayRaw >= 1 ? 1 : inlayRaw;

      const base0 = 4 + body0 * light + glint0 * gloss;
      const c0 = (base0 + (255 - base0) * inlay) / 255;
      rgb[outIdx] = Math.round((c0 <= 0 ? 0 : c0 >= 1 ? 1 : c0) * 255);

      const base1 = 13 + body1 * light + glint1 * gloss;
      const c1 = (base1 + (226 - base1) * inlay) / 255;
      rgb[outIdx + 1] = Math.round((c1 <= 0 ? 0 : c1 >= 1 ? 1 : c1) * 255);

      const base2 = 25 + body2 * light + glint2 * gloss;
      const c2 = (base2 + (157 - base2) * inlay) / 255;
      rgb[outIdx + 2] = Math.round((c2 <= 0 ? 0 : c2 >= 1 ? 1 : c2) * 255);

      outIdx += 3;
    }

    if (needNextFull) {
      const tmp = hPrevOff;
      hPrevOff = hCurrOff;
      hCurrOff = hNextOff;
      hNextOff = tmp;
    }
  }

  return rgb;
}
