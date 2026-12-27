// Makale kapağının deseni ve renkleri. Kaynak: `conduit-hub/docs/design/kanal.html`;
// aynı girdi prototiple aynı çıktıyı vermelidir.

// Her girdi: zemin, kanal, öne çıkan kanal, yazı.
export const PAL = [
  ['#0d5c3a', '#1b7850', '#f6d64a', '#ffffff'],
  ['#1d3bc1', '#3454dc', '#ffa98a', '#ffffff'],
  ['#e8502f', '#f27153', '#fff0cf', '#240800'],
  ['#571b45', '#75305f', '#ffb3c7', '#ffffff'],
  ['#f3b62a', '#ffcb58', '#1d3bc1', '#2b1d00'],
  ['#0a4a57', '#17687a', '#9ff0d4', '#ffffff'],
];

export const hash = (s: string) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
};

// Karonun kenarları: üst, sağ, alt, sol. `LINKS` her karo türünde kenarın bağlandığı kenardır.
const LINKS = [
  [3, 2, 1, 0],
  [1, 0, 3, 2],
  [2, 3, 0, 1],
];
const SIDES = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

// `(c, r)` karosunda `a` kenarından `b` kenarına giden yol parçası; `move` yeni bir yol başlatır.
function part(c: number, r: number, a: number, b: number, move: boolean) {
  const x = c * 40 + 20;
  const y = r * 40 + 20;
  const [ax, ay] = SIDES[a];
  const [bx, by] = SIDES[b];
  const cross = -ax * by + ay * bx;
  return (
    (move ? `M${x + ax * 20} ${y + ay * 20}` : '') +
    (cross ? `A20 20 0 0 ${cross > 0 ? 1 : 0} ` : 'L') +
    `${x + bx * 20} ${y + by * 20}`
  );
}

// Truchet karoları: her karonun dört kenarı bağlıdır, bu yüzden kanallar hiç kopmaz. En uzun
// kanal öne çıkar. `all` bütün kanalların, `longest` en uzun kanalın yol verisidir.
export function channelPaths(seed: string, C = 10, R = 7) {
  let s = hash(seed);
  const random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const tiles = Array.from({ length: C * R }, () => {
    const value = random();
    return value < 0.43 ? 0 : value < 0.86 ? 1 : 2;
  });

  let all = '';
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const links = LINKS[tiles[r * C + c]];
      all += part(c, r, 0, links[0], true);
      const other = [1, 2, 3].find((side) => side !== links[0])!;
      all += part(c, r, other, links[other], true);
    }
  }

  let longest = '';
  let length = 0;
  // Desenin kenarından giren kanalı sonuna kadar izler.
  const run = (c: number, r: number, side: number) => {
    let path = '';
    let n = 0;
    while (c >= 0 && r >= 0 && c < C && r < R && n < 200) {
      const exit = LINKS[tiles[r * C + c]][side];
      path += part(c, r, side, exit, !n);
      c += SIDES[exit][0];
      r += SIDES[exit][1];
      side = (exit + 2) % 4;
      n++;
    }
    if (n > length) {
      longest = path;
      length = n;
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

  return { all, longest };
}

// Desenin HTML'i. Çıktıda `seed` metni yer almaz; yalnızca deseni belirler.
export function art(seed: string, C = 10, R = 7) {
  const { all, longest } = channelPaths(seed, C, R);
  return `<span class="art" aria-hidden="true"><svg viewBox="0 0 ${C * 40} ${R * 40}" preserveAspectRatio="xMidYMid slice"><path class="p" d="${all}"/><path class="q" d="${all}"/><path class="h" d="${longest}"/></svg></span>`;
}
