// Real astronomy for Vancouver (49.283 N, 123.12 W), pure maths (no three.js, so tools/skycheck.mjs can test it in node).
// All angles in radians unless named *Deg. "date" = mean equator/equinox of the date (what the sidereal time uses).
export const D2R = Math.PI / 180, LAT = 49.283 * D2R, LON_DEG = -123.12;
const rev = x => ((x % 360) + 360) % 360;

// --- calendar: Vancouver clock time → UT. Pacific Daylight Time (UTC-7) from the 2nd Sunday of March 02:00 to the 1st Sunday of November 02:00
const dayOfYear = (y, m, d) => Math.round((Date.UTC(y, m, d) - Date.UTC(y, 0, 1)) / 864e5) + 1;
const nthSunday = (y, m, n) => { const first = new Date(Date.UTC(y, m, 1)).getUTCDay(); return 1 + ((7 - first) % 7) + 7 * (n - 1); };
export function utcOffset(year, doy, hour) {
  const a = dayOfYear(year, 2, nthSunday(year, 2, 2)) + 2 / 24, b = dayOfYear(year, 10, nthSunday(year, 10, 1)) + 1 / 24, t = doy + hour / 24;
  return t >= a && t < b ? 7 : 8;
}
export const daysInYear = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;
// days since J2000.0 (UT) for a local Vancouver clock time
export function dayNumber(year, doy, hour) { return (Date.UTC(year, 0, 1) - Date.UTC(2000, 0, 1, 12)) / 864e5 + (doy - 1) + (hour + utcOffset(year, doy, hour)) / 24; }
const DT = 69 / 86400;   // ΔT (TT − UT) ≈ 69 s in the 2020s
export function lst(d) { const T = d / 36525; return rev(280.46061837 + 360.98564736629 * d + 0.000387933 * T * T + LON_DEG) * D2R; }   // local mean sidereal time
export const obliquity = d => (23.439291 - 0.0130042 * d / 36525) * D2R;

// --- precession J2000 → mean equator of date (IAU 1976: ζ, z, θ), as a row-major 3×3
export function precession(d) {
  const T = (d + DT) / 36525, s = D2R / 3600;
  const z1 = (2306.2181 + 0.30188 * T + 0.017998 * T * T) * T * s, z2 = (2306.2181 + 1.09468 * T + 0.018203 * T * T) * T * s, th = (2004.3109 - 0.42665 * T - 0.041833 * T * T) * T * s;
  const cz = Math.cos(z1), sz = Math.sin(z1), cZ = Math.cos(z2), sZ = Math.sin(z2), ct = Math.cos(th), st = Math.sin(th);
  return [cZ * ct * cz - sZ * sz, -cZ * ct * sz - sZ * cz, -cZ * st, sZ * ct * cz + cZ * sz, -sZ * ct * sz + cZ * cz, -sZ * st, st * cz, -st * sz, ct];
}
export const mul3 = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
export const radec2v = (ra, dec) => [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
export function eclToEq(lam, bet, eps = 23.4392911 * D2R) {
  const x = Math.cos(bet) * Math.cos(lam), y = Math.cos(bet) * Math.sin(lam) * Math.cos(eps) - Math.sin(bet) * Math.sin(eps), z = Math.cos(bet) * Math.sin(lam) * Math.sin(eps) + Math.sin(bet) * Math.cos(eps);
  return [Math.atan2(y, x), Math.asin(Math.max(-1, Math.min(1, z)))];
}

// --- the sun: apparent ecliptic longitude of date (Meeus ch. 25, low precision, ~0.01°) and distance (AU)
export function sun(d) {
  const T = (d + DT) / 36525, L0 = 280.46646 + 36000.76983 * T, M = (357.52911 + 35999.05029 * T) * D2R, e = 0.016708634 - 0.000042037 * T;
  const C = (1.914602 - 0.004817 * T) * Math.sin(M) + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  const v = M + C * D2R, R = 1.000001018 * (1 - e * e) / (1 + e * Math.cos(v)), Om = (125.04 - 1934.136 * T) * D2R;
  return { lam: (L0 + C - 0.00569 - 0.00478 * Math.sin(Om)) * D2R, R };
}
export const sunEcl = d => sun(d).lam;

// --- the moon (Paul Schlyter's method: Keplerian orbit of date + the 12 biggest longitude, 5 latitude, 2 distance perturbations; ~2′)
export function moon(d) {
  const ds = d + DT + 1.5;   // Schlyter counts days from 1999 Dec 31 0h
  const N = rev(125.1228 - 0.0529538083 * ds) * D2R, i = 5.1454 * D2R, w = rev(318.0634 + 0.1643573223 * ds) * D2R, a = 60.2666, e = 0.0549, M = rev(115.3654 + 13.0649929509 * ds) * D2R;
  let E = M + e * Math.sin(M) * (1 + e * Math.cos(M)); for (let k = 0; k < 5; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const xv = a * (Math.cos(E) - e), yv = a * Math.sqrt(1 - e * e) * Math.sin(E), v = Math.atan2(yv, xv); let r = Math.hypot(xv, yv);
  const xh = r * (Math.cos(N) * Math.cos(v + w) - Math.sin(N) * Math.sin(v + w) * Math.cos(i)), yh = r * (Math.sin(N) * Math.cos(v + w) + Math.cos(N) * Math.sin(v + w) * Math.cos(i)), zh = r * Math.sin(v + w) * Math.sin(i);
  let lon = Math.atan2(yh, xh) / D2R, lat = Math.atan2(zh, Math.hypot(xh, yh)) / D2R;
  const Ms = rev(356.0470 + 0.9856002585 * ds) * D2R, ws = rev(282.9404 + 4.70935e-5 * ds) * D2R, Ls = Ms + ws, Lm = M + w + N, D = Lm - Ls, F = Lm - N, Mm = M, S = Math.sin;
  lon += -1.274 * S(Mm - 2 * D) + 0.658 * S(2 * D) - 0.186 * S(Ms) - 0.059 * S(2 * Mm - 2 * D) - 0.057 * S(Mm - 2 * D + Ms) + 0.053 * S(Mm + 2 * D) + 0.046 * S(2 * D - Ms) + 0.041 * S(Mm - Ms) - 0.035 * S(D) - 0.031 * S(Mm + Ms) - 0.015 * S(2 * F - 2 * D) + 0.011 * S(Mm - 4 * D);
  lat += -0.173 * S(F - 2 * D) - 0.055 * S(Mm - F - 2 * D) - 0.046 * S(Mm + F - 2 * D) + 0.033 * S(F + 2 * D) + 0.017 * S(2 * Mm + F);
  r += -0.58 * Math.cos(Mm - 2 * D) - 0.46 * Math.cos(2 * D);
  return { lam: lon * D2R, bet: lat * D2R, r };   // r in Earth radii
}

// --- planets: JPL "approximate positions of the planets" (J2000 ecliptic), geocentric with light time, → J2000 equatorial
const EL = {   // a, e, I, L, long. perihelion, long. node | rates per century
  mercury: [0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593, 0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  venus: [0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255, 0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418],
  earth: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
  mars: [1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  jupiter: [5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
};
export function helio(k, T) {
  const e0 = EL[k], a = e0[0] + e0[6] * T, e = e0[1] + e0[7] * T, I = (e0[2] + e0[8] * T) * D2R, L = e0[3] + e0[9] * T, wb = e0[4] + e0[10] * T, Om = (e0[5] + e0[11] * T) * D2R;
  const w = wb * D2R - Om; let M = (rev(L - wb)) * D2R, E = M + e * Math.sin(M);
  for (let n = 0; n < 8; n++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E), cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(Om), sO = Math.sin(Om), cI = Math.cos(I), sI = Math.sin(I);
  return [(cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp, (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp, sw * sI * xp + cw * sI * yp];
}
const EPS0 = 23.4392911 * D2R;
// → { v: J2000 equatorial unit vector, r: distance AU, hr: distance from the sun AU, phase angle }
export function planet(k, d) {
  const T = (d + DT) / 36525, Ea = helio('earth', T); let h = helio(k, T), x, y, z, r = 1;
  for (let n = 0; n < 2; n++) { x = h[0] - Ea[0]; y = h[1] - Ea[1]; z = h[2] - Ea[2]; r = Math.hypot(x, y, z); h = helio(k, T - r * 0.0057755 / 36525); }   // light time (AU × 8.3 min)
  const ce = Math.cos(EPS0), se = Math.sin(EPS0), hr = Math.hypot(...h);
  const ph = Math.acos(Math.max(-1, Math.min(1, (hr * hr + r * r - Math.hypot(...Ea) ** 2) / (2 * hr * r))));
  return { v: [x / r, (y * ce - z * se) / r, (y * se + z * ce) / r], r, hr, ph };
}
// visual magnitude (Mallama & Hilton 2018, simplified)
export function planetMag(k, r, hr, ph) {
  const p = ph / D2R, b = 5 * Math.log10(r * hr);
  if (k === 'mercury') return -0.613 + b + 0.06328 * p - 0.0016336 * p * p + 3.3644e-5 * p ** 3 - 3.4265e-7 * p ** 4 + 1.6893e-9 * p ** 5 - 3.0334e-12 * p ** 6;
  if (k === 'venus') return -4.384 + b - 0.01044 * p + 3.687e-4 * p * p - 2.814e-6 * p ** 3 + 8.938e-9 * p ** 4;
  if (k === 'mars') return -1.601 + b + 0.02267 * p - 1.302e-4 * p * p;
  if (k === 'jupiter') return -9.395 + b + 3.7e-4 * p + 6.16e-4 * p * p;
  return -8.914 + b + 0.026 * p;   // saturn (no rings tilt term: ±0.5)
}

// --- equatorial of date → horizon (alt, az from north through east) for local sidereal time
export function horizon(vDate, st, lat = LAT) {
  const [x, y, z] = vDate, ra = Math.atan2(y, x), dec = Math.asin(Math.max(-1, Math.min(1, z))), H = st - ra;
  const alt = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(H));
  return { alt, az: (az + 2 * Math.PI) % (2 * Math.PI) };
}
// topocentric correction for the moon (r in Earth radii): returns a corrected equatorial-of-date unit vector
export function topocentric(vDate, r, st, lat = LAT) {
  const o = [Math.cos(lat) * Math.cos(st) * 0.9966, Math.cos(lat) * Math.sin(st) * 0.9966, Math.sin(lat) * 0.9933];   // observer, Earth radii (oblate)
  const x = vDate[0] * r - o[0], y = vDate[1] * r - o[1], z = vDate[2] * r - o[2], n = Math.hypot(x, y, z);
  return { v: [x / n, y / n, z / n], r: n };
}
// atmospheric refraction (Bennett / Sæmundsson), true altitude → apparent altitude (radians)
export function refract(alt) { const h = alt / D2R; if (h < -1.9) return alt; return alt + (1.02 / Math.tan((h + 10.3 / (h + 5.11)) * D2R)) / 60 * D2R; }
// optical libration (Meeus ch. 53, without physical libration): how far the moon's face is turned toward us, degrees
export function libration(d, lam, bet) {
  const T = (d + DT) / 36525, I = 1.54242 * D2R, Om = rev(125.0445479 - 1934.1362891 * T) * D2R, F = rev(93.2720950 + 483202.0175233 * T) * D2R, W = lam - Om;
  const A = Math.atan2(Math.sin(W) * Math.cos(bet) * Math.cos(I) - Math.sin(bet) * Math.sin(I), Math.cos(W) * Math.cos(bet));
  let l = (A - F) / D2R; l = ((l + 180) % 360 + 360) % 360 - 180;
  return { l, b: Math.asin(-Math.sin(W) * Math.cos(bet) * Math.sin(I) - Math.sin(bet) * Math.cos(I)) / D2R };
}
// position angle of the moon's bright limb (from north through east), from both bodies' RA/Dec of date
export function brightLimb(sra, sdec, mra, mdec) { return Math.atan2(Math.cos(sdec) * Math.sin(sra - mra), Math.sin(sdec) * Math.cos(mdec) - Math.cos(sdec) * Math.sin(mdec) * Math.cos(sra - mra)); }
