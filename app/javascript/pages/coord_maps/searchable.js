// Text the way the searches compare it: case and the difference between a space
// and an underscore both fall away, so "zombie villager" finds zombie_villager and
// "iron_golem" finds an Iron Golem
export default function searchable(text) {
  return String(text || "").toLowerCase().replace(/[\s_]+/g, " ");
}

// A search cut into its parts. Commas separate them, and a part starting with
// "!" is something to leave out rather than look for - "!zombi" is everything
// but the zombies. Two, "!!", leave it out and take it off the map as well,
// rather than fading it. A "!" with nothing after it is still being typed, so
// it is no part at all.
export function searchTerms(text) {
  return searchable(text)
    .split(",")
    .map((part) => {
      const trimmed = part.trim();
      return {
        text:    trimmed.replace(/^!+/, "").trim(),
        exclude: trimmed.startsWith("!"),
        hide:    trimmed.startsWith("!!"),
      };
    })
    .filter((term) => term.text);
}

// Whether the terms find something, given whether it answers to a single one.
// Any one term looking for it is enough, and with only things to leave out
// everything else is found - but anything a "!" term answers to never is.
export function found(terms, answers) {
  const looking = terms.filter((term) => !term.exclude);
  if (looking.length > 0 && !looking.some(answers)) {
    return false;
  }
  return !terms.some((term) => term.exclude && answers(term));
}

// Whether a "!!" part answers to it, which takes it off the map altogether
export function hides(terms, answers) {
  return terms.some((term) => term.hide && answers(term));
}
