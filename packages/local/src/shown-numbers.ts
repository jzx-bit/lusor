const SPACE = "[ \\u00a0\\u202f]";
const TOKEN = new RegExp(`\\d+(?:(?:[.,'\\u2019]\\d+)|(?:${SPACE}\\d{3}(?!\\d)))*`, "g");
const GROUPED: ReadonlyArray<{ shape: RegExp; group: RegExp }> = [
  { shape: /^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/, group: /,/g },
  { shape: /^[1-9]\d?(?:,\d{2})+,\d{3}(?:\.\d+)?$/, group: /,/g },
  { shape: /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/, group: /\./g },
  { shape: /^[1-9]\d{0,2}(?:['\u2019]\d{3})+(?:[.,]\d+)?$/, group: /['\u2019]/g },
  { shape: /^[1-9]\d{0,2}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?$/, group: /[ \u00a0\u202f]/g },
];
const NEGATIVE = /[-\u2212(]\s?[^\d\s]{0,3}\s?$/;
const DIALLED = /\+?\(?\d[\d ()-]{5,38}\d/g;
const MIN_DIALLED_DIGITS = 7;
const COUNT = `(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?${SPACE}?`;
const GAP = "[ \\t\\u00a0\\u202f]*";
const UNIT_ZEROS: Record<string, number> = { 천: 3, 만: 4, 억: 8, 百: 2, 千: 3, 万: 4, 萬: 4, 亿: 8, 億: 8 };
const HAN_YI = "[百千万萬]?[亿億]";
const HAN_WAN = "[百千]?[万萬](?![亿億])";
const SCALED_PART = new RegExp(`(${COUNT})(천?[만억]|천|${HAN_YI}|${HAN_WAN}|千)`, "g");
// Units only get smaller within one amount: "3만 5천" is one number, "1만 2만" is two.
const KOREAN = new RegExp(
  `(?<!\\d)(?=${COUNT}[천만억])(?:${COUNT}천?억${GAP})?(?:${COUNT}천?만${GAP})?(?:${COUNT}천(?![만억]))?`, "g",
);
// Require a complete first unit. In "1亿 2万亿", the second count starts a new amount.
// Only read 千 after a larger unit, so "3千米" is not a count of 3000.
const HAN = new RegExp(
  `(?<![\\d.])${COUNT}(?:${HAN_YI}(?:${GAP}${COUNT}${HAN_WAN})?|${HAN_WAN})(?:${GAP}${COUNT}千(?![万萬亿億米克瓦]))?`, "g",
);

/** The values a written number can stand for. "1.299" is 1.299 or 1299, since the page does not say which way it writes numbers. */
function readings(token: string): number[] {
  const out: number[] = [];
  for (const { shape, group } of GROUPED) {
    if (shape.test(token)) out.push(Number(token.replace(group, "").replace(",", ".")));
  }
  if (/^\d+(?:\.\d+)?$/.test(token)) out.push(Number(token));
  else if (/^\d+,\d+$/.test(token) && out.length === 0) out.push(Number(token.replace(",", ".")));
  if (out.length === 0 || / /.test(token)) {
    for (const part of token.split(out.length === 0 ? /[ \u00a0\u202f]/ : / /)) {
      if (part !== token) out.push(...readings(part));
      else out.push(...(part.match(/\d+/g) ?? []).map(Number));
    }
  }
  return out;
}

/** "3만 5천" and "3万5千" both show 35000. */
function scaledValue(amount: string): number {
  let total = 0;
  for (const [, count, unit] of amount.matchAll(SCALED_PART)) {
    let zeros = 0;
    for (const character of unit!) zeros += UNIT_ZEROS[character]!;
    // INVARIANT: scale by exponent, not multiplication, because 0.14 * 10000 is 1400.0000000000002.
    total += Number(`${count!.replace(/[^\d.]/g, "")}e${zeros}`);
  }
  return total;
}

/** The numbers a text shows, as values: "$1,299.00" shows 1299, and neither 299 nor 1. */
export class ShownNumbers {
  private readonly values = new Set<number>();
  private readonly dialled = new Set<string>();

  constructor(text: string) {
    for (const match of text.matchAll(TOKEN)) {
      const before = text.slice(Math.max(0, match.index - 6), match.index);
      const values = readings(match[0]);
      if (/(?:^|\D)\.$/.test(before) && /^\d+$/.test(match[0])) values.push(Number(`0.${match[0]}`));
      for (const value of values) {
        if (!Number.isFinite(value)) continue;
        this.values.add(value);
        if (NEGATIVE.test(before) && Number.isFinite(-value)) this.values.add(-value);
      }
    }
    for (const pattern of [KOREAN, HAN]) {
      for (const match of text.matchAll(pattern)) {
        const value = scaledValue(match[0]);
        if (!Number.isFinite(value)) continue;
        this.values.add(value);
        if (NEGATIVE.test(text.slice(Math.max(0, match.index - 6), match.index))) this.values.add(-value);
      }
    }
    for (const [run] of text.matchAll(DIALLED)) this.dialled.add(run.replace(/\D/g, ""));
  }

  has(value: number): boolean {
    if (!Number.isFinite(value)) return false;
    if (this.values.has(value)) return true;
    const digits = String(value);
    return /^\d+$/.test(digits) && digits.length >= MIN_DIALLED_DIGITS && this.dialled.has(digits);
  }
}
