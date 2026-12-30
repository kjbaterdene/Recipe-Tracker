// Finds the times in a cooking step ("simmer for 20 to 25 minutes") and names each one after what's happening.
import { value } from "./scale.js";

const N = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d*\s?[½⅓⅔¼¾]|\d+\.\d+|\d+)(?:\s*\[\?\])?`;
const UNIT = String.raw`(hours?|hrs?\b\.?|minutes?|mins?\b\.?|seconds?|secs?\b\.?)`;
const TIME = new RegExp(String.raw`(?<![\w./])(?:(${N})(?:\s*(?:-|–|—|to|or)\s*${N})?[\s-]*${UNIT}(?:(?:\s*,)?(?:\s+and)?\s+(${N})[\s-]*${UNIT})?|(half an?|half|an?|one)\s+(hour|minute))(?![a-z])`, "gi");
const SIZE = { h: 3600, m: 60, s: 1 };
const seconds = (n, unit) => value(n.replace(/\s*\[\?\]/, "")) * SIZE[unit[0].toLowerCase()];

// For "20 to 25 minutes" the timer is 20, so there's time to look before it's overdone.
export function findTimes(text) {
  const out = [];
  for (const m of text.matchAll(TIME)) {
    const [all, n, unit, n2, unit2, word, wordUnit] = m;
    const total = Math.round(word ? (/^half/i.test(word) ? .5 : 1) * SIZE[wordUnit[0].toLowerCase()] : seconds(n, unit) + (n2 && SIZE[unit2[0].toLowerCase()] < SIZE[unit[0].toLowerCase()] ? seconds(n2, unit2) : 0));
    if (total >= 5 && total <= 172_800) out.push({ start: m.index, end: m.index + all.length, seconds: total });
  }
  return out;
}

export function sayTime(s) {
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return [h && `${h} hr`, m && `${m} min`, s % 60 && `${s % 60} sec`].filter(Boolean).join(" ");
}
export function countdown(s) {
  const two = n => String(n).padStart(2, "0"), h = Math.floor(s / 3600);
  return (h ? h + ":" + two(Math.floor(s % 3600 / 60)) : Math.floor(s / 60)) + ":" + two(s % 60);
}

const VERBS = [["bak(?:e|es|ed|ing)", "Baking"], ["roast", "Roasting"], ["broil", "Broiling"], ["grill", "Grilling"], ["simmer", "Simmering"], ["boil", "Boiling"], ["steam", "Steaming"], ["poach", "Poaching"], ["brais(?:e|es|ed|ing)", "Braising"],
  ["(?:pan-?|deep-?|stir-?)?fr(?:y|ies|ied|ying)", "Frying"], ["saut[eé](?:s|ed|ing|ing)?", "Sautéing"], ["sear", "Searing"], ["brown", "Browning"], ["toast", "Toasting"], ["cook", "Cooking"], ["microwav(?:e|es|ed|ing)", "Microwaving"], ["reduc(?:e|es|ed|ing)", "Reducing"],
  ["(?:rest|stand|sit|set aside)", "Resting"], ["ris(?:e|es|ing)", "Rising"], ["(?:proof|prove)", "Proofing"], ["(?:chill|refrigerat(?:e|es|ed|ing)|fridge|refrigerator)", "Chilling"], ["(?:freez(?:e|es|ing)|freezer)", "Freezing"], ["cool", "Cooling"],
  ["marinat(?:e|es|ed|ing)", "Marinating"], ["soak", "Soaking"], ["steep", "Steeping"], ["brew", "Brewing"], ["knead", "Kneading"], ["(?:whisk|whip)", "Whisking"], ["(?:beat|cream)", "Beating"], ["(?:mix|blend|process)", "Mixing"], ["stir", "Stirring"], ["preheat", "Preheating"], ["heat", "Heating"], ["melt", "Melting"]]
  .map(([word, name]) => [new RegExp(`(?<![\\w-])${word}(?:s|es|ed|ped|ing|ping|ring)?(?![\\w-])`, "gi"), name]);

export function stepName(text, at, number) {
  const from = Math.max(0, ...[...text.slice(0, at).matchAll(/[.;!?]\s/g)].map(m => m.index + 1));
  const rest = text.slice(at).search(/[.;!?](?:\s|$)/);
  // Not actions: "until golden brown", "over medium heat", "ice cream". Blanked out, so positions stay the same.
  const clean = text.replace(/\b(?:until|when|once)\b[^,.;\d]*|\b(?:over|on|the|medium|high|low|gentle|residual)(?:-\w+)?\s+heat\b|\b(?:golden|lightly|ice|sour|heavy|whipping|cooking)\s+(?:brown|cream|time)\b/gi, m => " ".repeat(m.length));
  const find = (a, b, last, any) => {
    let best = null;
    for (const [word, name] of VERBS) for (const m of clean.slice(a, b).matchAll(word)) {
      if (!any && /ing$/i.test(m[0])) continue; // "cook, stirring often, for 5 minutes" is Cooking
      if (!best || (last ? m.index > best.at : m.index < best.at)) best = { at: m.index, name };
    }
    return best?.name;
  };
  const end = rest < 0 ? text.length : at + rest;
  return find(from, at, true) || find(at, end, false) || find(from, end, true, true) || find(0, from, true) || `Step ${number}`;
}
