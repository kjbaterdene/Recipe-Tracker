// Multiplies the amounts in a recipe. It only changes numbers it's sure about: an amount it can't place gets a [?].
const NUM = String.raw`(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+\s+\d+\/\d+|\d+\/\d+|\d*\s?[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]|\d+[.,]\d+|\d+)`;
const GLYPH = { "½": 1/2, "⅓": 1/3, "⅔": 2/3, "¼": 1/4, "¾": 3/4, "⅕": 1/5, "⅖": 2/5, "⅗": 3/5, "⅘": 4/5, "⅙": 1/6, "⅚": 5/6, "⅛": 1/8, "⅜": 3/8, "⅝": 5/8, "⅞": 7/8 };
const WORDS = { half: .5, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
// Units that change with the amount ("1 cup", "2 cups"), short ones that don't, and packages, whose printed size stays the same.
const PLURAL = "cup|tablespoon|teaspoon|ounce|pound|gram|kilogram|liter|litre|milliliter|millilitre|pint|quart|gallon|stick|clove|slice|sprig|stalk|head";
const SHORT = "tbsps?|tbs|tsps?|fl|oz|lbs?|kg|mg|g|ml|cl|dl|l|c|T|pts?|qts?|doz|dozen";
const PACK = "can|tin|jar|package|packet|bag|box|bottle|carton|container|envelope|block|tub";
const UNIT = `(?:(?:${PLURAL}|${PACK})s?|${SHORT}|pkgs?|boxes)\\b\\.?`;
const METRIC = /^\s*(?:\[\?\]\s*)?(?:grams?|kilograms?|kg|mg|g|millilit(?:er|re)s?|lit(?:er|re)s?|ml|cl|dl|l)\b/i;
const AMOUNT = new RegExp(`(?<![\\w.,]|\\d/)(${NUM})(?:(\\s*(?:-|–|—|to|or)\\s*)(${NUM}))?`, "gi");
const HAS_UNIT = new RegExp(`^\\s*(?:\\[\\?\\]\\s*)?-?\\s*${UNIT}`, "i");
const SIZE = new RegExp(`^\\s*[x×]\\s*\\d+\\b(?!\\s*${UNIT})`, "i"); // "9x13", but not "2 x 400 g"
const PACKED = new RegExp(`(?:^|\\s)(?:${PACK}|pkg|boxe)s?\\.?\\s*$`, "i");

export function value(text) {
  const t = text.trim();
  if (/^\d{1,3}(,\d{3})+$/.test(t)) return +t.replace(/,/g, "");
  const glyph = t.match(/^(\d*)\s?([^\d\s.,/])$/);
  if (glyph) return +glyph[1] + GLYPH[glyph[2]];
  return t.replace(",", ".").split(/\s+/).reduce((sum, p) => { const [a, b] = p.split("/"); return sum + (b ? a / b : +a); }, 0);
}
export function show(n, decimals) {
  const trim = x => String(+x.toFixed(x < 10 ? 2 : 1));
  if (decimals) return trim(n);
  const whole = Math.floor(n + 1e-6), part = n - whole;
  if (part < .004) return String(whole);
  for (const d of [2, 3, 4, 8, 6, 16, 5]) {
    const top = Math.round(part * d);
    if (top && Math.abs(part - top / d) < .002) return (whole ? whole + " " : "") + top + "/" + d;
  }
  return trim(n);
}

export function scaleLine(line, by) {
  if (by === 1) return line;
  const word = line.match(/^(half|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)( an?)?\b(?!-)/i);
  if (word) line = (word[1].toLowerCase() === "half" ? "1/2" : WORDS[word[1].toLowerCase()]) + line.slice(word[0].length);
  else if (/^an?\s+(?!little|few|bit|pinch|dash|splash|drizzle|handful|sprinkl|squeeze)/i.test(line)) return line + " [?]";

  let lead = null; // the line's main amount: { unit }
  return line.replace(AMOUNT, (all, a, join, b, at) => {
    const before = line.slice(0, at), after = line.slice(at + all.length);
    const unit = HAS_UNIT.test(after);
    // Sizes, percentages and temperatures: "9-inch", "2%", "350°F", "80/20".
    const size = SIZE.test(after) || /^\s*(?:%|°|º|["”″]|-?\s*(?:inch|in\b|cm\b|mm\b|degrees?|percent))/i.test(after) || (/^-[a-z]/i.test(after) && !unit);
    let sure = false, change = false;
    if (size) sure = Boolean(lead) || /^\s*(%|°|º|percent|degrees?)/i.test(after);
    else if (!lead) {
      // "2 cups", "about 2 cups", "juice of 1 lemon", "flour, 500 g", "eggs 3"
      change = !before.trim() || unit || /\b(of|about|approx\.?|around|from|makes|serves|~)\s*$/i.test(before) || !after.trim();
      if (change) lead = { unit, end: at + all.length };
    } else {
      const between = line.slice(lead.end, at);
      const paren = before.lastIndexOf("(") > before.lastIndexOf(")") ? before.slice(0, before.lastIndexOf("(")) : null;
      // "2 (14 oz) cans", "1 can (14 oz)", "2 x 400 g", "2 14-oz cans", "2 chicken breasts (6 oz each)"
      const pack = (paren !== null && (PACKED.test(paren) || /[\d½⅓⅔¼¾⅛]\s*$/.test(paren) || /^[^)]*\beach\b/i.test(after))) || /^\s*(?:x|×)?\s*$/i.test(between);
      if (pack) sure = true;
      else if (/(?:\+|\bplus|\band)\s*$/i.test(before)) change = true; // "1 egg plus 1 yolk"
      else if (!unit) sure = paren === null || !/^\s*(?:about|~)?\s*$/i.test(before.slice(before.lastIndexOf("(") + 1));
      else change = lead.unit && (paren !== null || /(?:\+|\/|=|,|;|\b(?:plus|and|or|about))\s*$/i.test(before));
    }
    if (!change) return sure || /^\s*\[\?\]/.test(after) ? all : all + " [?]";
    const decimals = METRIC.test(after) || /\d[.,]\d/.test(all);
    const times = t => show(value(t) * by, decimals);
    return times(a) + (b ? join + times(b) : "");
  }).replace(new RegExp(`(?<![\\w/])(${NUM})(\\s+(?:\\[\\?\\]\\s*)?)(${PLURAL}|${PACK})(e?s)?\\b`, "gi"), (all, n, gap, unit, s) =>
    // "2 cup" → "2 cups", "1 cups" → "1 cup"
    n + gap + unit + (value(n) > 1 ? s || (/x$/i.test(unit) ? "es" : "s") : ""));
}

// Scales what's listed under Ingredients, and the number it serves. Directions stay as written.
export function scaleRecipe(md, by) {
  if (by === 1) return md;
  let section = "", marked = false;
  const mark = `**Scaled:** ${show(by)}×`;
  return md.split("\n").map(line => {
    const h = line.match(/^##\s+(.+)/);
    if (h) section = h[1].trim().toLowerCase();
    if (!section && !marked && /^\*\*[^*]+:\*\*/.test(line)) {
      marked = true;
      return line.replace(/(\*\*Serves:\*\*\s*)([^·|]+?)(\s*(?:[·|]|$))/i, (_, label, n, rest) => label + scaleLine(n, by) + rest) + " · " + mark;
    }
    const item = section === "ingredients" && line.match(/^(\s*[-*+]\s+)(.+)/);
    return item ? item[1] + scaleLine(item[2], by) : line;
  }).join("\n").replace(/^#\s.+/m, title => marked ? title : title + "\n\n" + mark);
}
