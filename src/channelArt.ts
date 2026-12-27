// Username'den renk ve kanal deseni: conduit-hub `docs/design/kanal.html`'deki `PAL`, `hash` ve
// `art` kuralları.

// [zemin, kanal, öne çıkan kanal, yazı]
const PAL = [
  ['#0d5c3a', '#1b7850', '#f6d64a', '#ffffff'],
  ['#1d3bc1', '#3454dc', '#ffa98a', '#ffffff'],
  ['#e8502f', '#f27153', '#fff0cf', '#240800'],
  ['#571b45', '#75305f', '#ffb3c7', '#ffffff'],
  ['#f3b62a', '#ffcb58', '#1d3bc1', '#2b1d00'],
  ['#0a4a57', '#17687a', '#9ff0d4', '#ffffff'],
] as const;

export function hash(seed: string): number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
}

export function paletteOf(seed: string) {
  return PAL[hash(seed) % PAL.length];
}

// Karonun kenarları: 0 üst, 1 sağ, 2 alt, 3 sol. `LINKS[karo][kenar]` bağlı olduğu kenardır.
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

export const ART_COLUMNS = 10;
export const ART_ROWS = 7;
export const TILE = 40;

// Bir karonun `from` kenarından `to` kenarına giden parçası; `move` yeni bir çizgi başlatır.
function segment(column: number, row: number, from: number, to: number, move: boolean) {
  const half = TILE / 2;
  const x = column * TILE + half;
  const y = row * TILE + half;
  const [ax, ay] = SIDES[from];
  const [bx, by] = SIDES[to];
  const turn = -ax * by + ay * bx;
  const start = move ? `M${x + ax * half} ${y + ay * half}` : '';
  const curve = turn ? `A${half} ${half} 0 0 ${turn > 0 ? 1 : 0} ` : 'L';
  return `${start}${curve}${x + bx * half} ${y + by * half}`;
}

// `all` bütün kanalların, `longest` en uzun kanalın yol verisidir.
export function channelArt(seed: string) {
  let state = hash(seed);
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const tiles = Array.from({ length: ART_COLUMNS * ART_ROWS }, () => {
    const value = random();
    return value < 0.43 ? 0 : value < 0.86 ? 1 : 2;
  });
  const linksAt = (column: number, row: number) => LINKS[tiles[row * ART_COLUMNS + column]];

  let all = '';
  for (let row = 0; row < ART_ROWS; row++) {
    for (let column = 0; column < ART_COLUMNS; column++) {
      const links = linksAt(column, row);
      const other = [1, 2, 3].find((side) => side !== links[0])!;
      all += segment(column, row, 0, links[0], true);
      all += segment(column, row, other, links[other], true);
    }
  }

  let longest = '';
  let longestLength = 0;
  // Kenardan girip desenden çıkana kadar kanalı izler.
  const follow = (column: number, row: number, side: number) => {
    let path = '';
    let length = 0;
    while (
      column >= 0 &&
      row >= 0 &&
      column < ART_COLUMNS &&
      row < ART_ROWS &&
      length < 200
    ) {
      const exit = linksAt(column, row)[side];
      path += segment(column, row, side, exit, !length);
      column += SIDES[exit][0];
      row += SIDES[exit][1];
      side = (exit + 2) % 4;
      length++;
    }
    if (length > longestLength) {
      longest = path;
      longestLength = length;
    }
  };
  for (let row = 0; row < ART_ROWS; row++) {
    follow(0, row, 3);
    follow(ART_COLUMNS - 1, row, 1);
  }
  for (let column = 0; column < ART_COLUMNS; column++) {
    follow(column, 0, 0);
    follow(column, ART_ROWS - 1, 2);
  }

  return { all, longest };
}
