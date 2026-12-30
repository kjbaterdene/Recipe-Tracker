// Writes measurements one way everywhere: tsp, tbsp, cup(s), fl oz, oz, lb, g, kg, ml, L, pint(s), quart(s), gallon(s).
// Only spelling, capitals and full stops change. Amounts are never converted.
const FRACTIONS = "½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞";
// What has to come before a unit that could also be an ordinary word or letter ("pound the chicken", "vitamin C").
const AFTER = `(?<=(?:[\\d${FRACTIONS}]|\\[\\?\\]|\\b(?:one|two|three|four|five|six|eight|ten|twelve|half|heaping|heaped|level|scant|rounded|generous))[\\s-]*)`;
const END = "(?![\\w'’-]|\\.\\w)(\\.?)";
const rule = (words, to, flags = "gi", before = AFTER) => [new RegExp(`${before}(?:${words})${END}`, flags), to];

const RULES = [
  // Nothing else is spelled like these, so they don't need a number.
  rule("tablespoons?|tbsps?|tbls?p?s?|tbs|tblsps?", "tbsp", "gi", "(?<![A-Za-z])"),
  rule("teaspoons?|tsps?|teasp", "tsp", "gi", "(?<![A-Za-z])"),
  rule("fluid\\s+ounces?|fl\\.?\\s*oz|fl\\.?\\s*ounces?", "fl oz"),
  rule("ounces?|ozs?", "oz"),
  rule("pounds?|lbs?", "lb"),
  rule("kilograms?|kilogrammes?|kgs?|kilos?", "kg"),
  rule("grams?|grammes?|gms?|g", "g"),
  rule("millilit(?:er|re)s?|mls?", "ml"),
  rule("lit(?:er|re)s?|l", "L"),
  rule("cups?", "cup"), rule("pints?|pts?", "pint"), rule("quarts?|qts?", "quart"), rule("gallons?|gals?", "gallon"),
];
// One-letter forms, where capitals matter. Only in ingredient lists: elsewhere "350 C" is a temperature.
const LETTERS = [rule("T|TB|Tb", "tbsp", "g"), rule("t", "tsp", "g"), rule("[cC]", "cup", "g")];
const COUNTED = new RegExp(`((?:\\d+\\s+)?\\d+\\/\\d+|\\d*\\s?[${FRACTIONS}]|\\d*\\.\\d+|\\d+)(\\s*(?:\\[\\?\\]\\s*)?(?:(?:heaping|heaped|level|scant|rounded|generous)\\s+)?)(cup|pint|quart|gallon)s?\\b(?!-)`, "g");
const several = n => /^\d+\s+\d|^\d+\s?[^\d\s./]/.test(n) || (!/[/½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/.test(n) && +n > 1);

export function lineUnits(line, ingredient = true) {
  for (const [from, to] of ingredient ? [...LETTERS, ...RULES] : RULES) line = line.replace(from, (all, dot, at) => {
    // "2 tbsp. butter" loses its full stop. "Add 2 tbsp. Stir." keeps it.
    const rest = line.slice(at + all.length);
    return to + (dot && !ingredient && /^\s*$|^\s+[^a-z\d(]/.test(rest) ? "." : "");
  });
  return line.replace(COUNTED, (_, n, gap, unit) => n + gap + unit + (several(n) ? "s" : ""));
}

export function fixUnits(md) {
  let section = "";
  return md.split("\n").map(line => {
    const h = line.match(/^##\s+(.+)/);
    if (h) section = h[1].trim().toLowerCase();
    // Names, headings and the facts line stay as they are.
    return !section || line.startsWith("#") || /^\*?Source:/i.test(line) ? line : lineUnits(line, section === "ingredients");
  }).join("\n");
}
