// Testlerin beklenen değer kaynağı: conduit-hub `docs/design/kanal.html` içindeki `PAL`, `hash`
// ve `art` kurallarının kopyası. Ürün kodunu kullanmaz.

export const PAL = [
  ['#0d5c3a', '#1b7850', '#f6d64a', '#ffffff'],
  ['#1d3bc1', '#3454dc', '#ffa98a', '#ffffff'],
  ['#e8502f', '#f27153', '#fff0cf', '#240800'],
  ['#571b45', '#75305f', '#ffb3c7', '#ffffff'],
  ['#f3b62a', '#ffcb58', '#1d3bc1', '#2b1d00'],
  ['#0a4a57', '#17687a', '#9ff0d4', '#ffffff'],
];

export function referenceHash(seed: string): number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
}

// Desenin iki yol verisi: bütün kanallar (`all`) ve öne çıkan en uzun kanal (`best`).
export function referenceArt(seed: string, C = 10, R = 7) {
  let s = referenceHash(seed);
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const G = Array.from({ length: C * R }, () => {
    const r = rnd();
    return r < 0.43 ? 0 : r < 0.86 ? 1 : 2;
  });
  const L = [
    [3, 2, 1, 0],
    [1, 0, 3, 2],
    [2, 3, 0, 1],
  ];
  const D = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  const part = (c: number, r: number, a: number, b: number, move: boolean) => {
    const X = c * 40 + 20;
    const Y = r * 40 + 20;
    const [ax, ay] = D[a];
    const [bx, by] = D[b];
    const cr = -ax * by + ay * bx;
    return (
      (move ? `M${X + ax * 20} ${Y + ay * 20}` : '') +
      (cr ? `A20 20 0 0 ${cr > 0 ? 1 : 0} ` : 'L') +
      `${X + bx * 20} ${Y + by * 20}`
    );
  };
  let all = '';
  let best = '';
  let longest = 0;
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const l = L[G[r * C + c]];
      all += part(c, r, 0, l[0], true);
      const o = [1, 2, 3].find((d) => d !== l[0])!;
      all += part(c, r, o, l[o], true);
    }
  }
  const run = (c: number, r: number, d: number) => {
    let path = '';
    let n = 0;
    while (c >= 0 && r >= 0 && c < C && r < R && n < 200) {
      const e = L[G[r * C + c]][d];
      path += part(c, r, d, e, !n);
      c += D[e][0];
      r += D[e][1];
      d = (e + 2) % 4;
      n++;
    }
    if (n > longest) {
      best = path;
      longest = n;
    }
  };
  for (let r = 0; r < R; r++) {
    run(0, r, 3);
    run(C - 1, r, 1);
  }
  for (let c = 0; c < C; c++) {
    run(c, 0, 0);
    run(c, R - 1, 2);
  }
  return { all, best };
}
