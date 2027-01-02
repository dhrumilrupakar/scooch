// A very short film for the front page, painted as it plays: a ferry crosses a harbour after sunset.
export const LENGTH = 48;
const W = 640, H = 360, SEA = 232;
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), rgb = (c, a = 1) => `rgba(${c.map(Math.round).join(",")},${a})`;
const ridge = (x, seed) => Math.sin(x * 0.011 + seed) * 16 + Math.sin(x * 0.027 + seed * 2.3) * 7 + Math.sin(x * 0.071 + seed * 4.1) * 2.5;
const LAMPS = Array.from({ length: 26 }, (_, i) => ({ x: (i * 97.3 + 31) % 700, y: SEA - 3 - ((i * 37) % 11), warm: i % 4 !== 0, on: (i * 53 % 29) / 29 }));

export function paint(ctx, t) {
  const night = Math.min(1, t / LENGTH), slide = t * 1.6;
  const sky = ctx.createLinearGradient(0, 0, 0, SEA);
  sky.addColorStop(0, rgb(mix([24, 44, 62], [5, 11, 19], night)));
  sky.addColorStop(0.62, rgb(mix([86, 104, 112], [18, 38, 50], night)));
  sky.addColorStop(1, rgb(mix([224, 146, 92], [78, 66, 62], night)));
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, SEA);

  const moon = [498 - t * 0.9, 150 - t * 2.1];
  const halo = ctx.createRadialGradient(...moon, 6, ...moon, 90);
  halo.addColorStop(0, rgb([236, 226, 204], 0.28 * (0.3 + night))); halo.addColorStop(1, "rgba(236,226,204,0)");
  ctx.fillStyle = halo; ctx.fillRect(0, 0, W, SEA);
  ctx.fillStyle = rgb([240, 232, 214], 0.45 + night * 0.5); ctx.beginPath(); ctx.arc(...moon, 11, 0, 7); ctx.fill();

  for (const [seed, height, near, color] of [[1.2, 52, 0.4, mix([74, 88, 96], [16, 29, 38], night)], [4.6, 26, 1, mix([36, 47, 54], [7, 14, 19], night)]]) {
    ctx.fillStyle = rgb(color); ctx.beginPath(); ctx.moveTo(0, SEA);
    for (let x = 0; x <= W; x += 8) ctx.lineTo(x, SEA - height - ridge(x + slide * near, seed) * (near < 1 ? 1.2 : 0.8));
    ctx.lineTo(W, SEA); ctx.fill();
  }

  const sea = ctx.createLinearGradient(0, SEA, 0, H);
  sea.addColorStop(0, rgb(mix([150, 108, 82], [30, 42, 48], night))); sea.addColorStop(0.3, rgb(mix([52, 68, 76], [12, 25, 32], night))); sea.addColorStop(1, rgb(mix([14, 26, 34], [3, 8, 12], night)));
  ctx.fillStyle = sea; ctx.fillRect(0, SEA, W, H - SEA);

  const streak = (x, color, strength, wide, deep) => {
    for (let y = SEA + 3, i = 0; y < SEA + deep; y += 4 + i * 0.35, i++) {
      const sway = Math.sin(t * 2.1 + y * 0.35 + x) * (1 + i * 0.5), w = wide * (0.5 + 0.5 * Math.abs(Math.sin(t * 1.3 + y + x * 0.2))) + i * 0.3;
      ctx.fillStyle = rgb(color, strength * (1 - (y - SEA) / deep)); ctx.fillRect(x + sway - w / 2, y, w, 1.6);
    }
  };
  streak(moon[0], [240, 232, 214], 0.22 + night * 0.35, 20, 124);
  for (const lamp of LAMPS) {
    if (night < lamp.on * 0.55) continue;
    const x = ((lamp.x - slide + 700) % 700) - 30, color = lamp.warm ? [255, 190, 112] : [206, 226, 228];
    ctx.fillStyle = rgb(color, 0.95); ctx.fillRect(x, lamp.y, 2, 2); streak(x, color, 0.3, 2.5, 34);
  }

  // the lighthouse turns once every eight seconds
  const turn = (t / 8) * Math.PI * 2, reach = Math.cos(turn), facing = Math.max(0, Math.sin(turn)), lx = 92, ly = SEA - 47;
  const beam = ctx.createLinearGradient(lx, ly, lx + reach * 420, ly);
  beam.addColorStop(0, rgb([255, 240, 206], 0.34 * (0.35 + night))); beam.addColorStop(1, "rgba(255,240,206,0)");
  ctx.fillStyle = beam; ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + reach * 420, ly - 26); ctx.lineTo(lx + reach * 420, ly + 14); ctx.fill();
  ctx.fillStyle = rgb(mix([28, 36, 42], [5, 10, 14], night)); ctx.beginPath(); ctx.moveTo(lx - 5, SEA); ctx.lineTo(lx - 3, ly + 3); ctx.lineTo(lx + 3, ly + 3); ctx.lineTo(lx + 5, SEA); ctx.fill(); ctx.fillRect(lx - 4, ly - 4, 8, 4);
  ctx.fillStyle = rgb([255, 236, 196], 0.6 + facing * 0.4); ctx.beginPath(); ctx.arc(lx, ly, 2 + facing * 4, 0, 7); ctx.fill();

  const x = -170 + (t / LENGTH) * 800, y = SEA + 30 + Math.sin(t * 0.9) * 1.1, dark = mix([26, 34, 40], [6, 11, 15], night);
  ctx.fillStyle = rgb(dark);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 168, y); ctx.lineTo(x + 158, y + 17); ctx.lineTo(x + 10, y + 17); ctx.fill();
  ctx.fillRect(x + 14, y - 15, 136, 15); ctx.fillRect(x + 30, y - 28, 100, 13); ctx.fillRect(x + 96, y - 38, 26, 10); ctx.fillRect(x + 52, y - 43, 12, 15);
  for (const [from, to, top, step] of [[20, 146, -11, 9], [36, 126, -24, 9], [99, 120, -35, 6]])
    for (let w = from; w < to; w += step) { ctx.fillStyle = rgb([255, 196, 118], 0.95); ctx.fillRect(x + w, y + top, step * 0.6, 6); }
  for (let w = 20; w < 150; w += 9) streakBelow(ctx, x + w, y + 18, t, w);
  ctx.fillStyle = rgb([226, 232, 230], 0.2); for (let i = 0; i < 9; i++) ctx.fillRect(x - 8 - i * 15, y + 15 + (i % 3), 11 - i * 0.7, 1.4);
}

function streakBelow(ctx, x, top, t, seed) {
  for (let i = 0; i < 11; i++) { ctx.fillStyle = rgb([255, 184, 104], 0.34 * (1 - i / 11)); ctx.fillRect(x + Math.sin(t * 2.4 + i * 0.9 + seed) * (1 + i * 0.35), top + i * 4, 4.5, 1.7); }
}
