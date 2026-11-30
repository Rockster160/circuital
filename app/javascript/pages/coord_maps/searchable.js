// Text the way the searches compare it: case and the difference between a space
// and an underscore both fall away, so "zombie villager" finds zombie_villager and
// "iron_golem" finds an Iron Golem
export default function searchable(text) {
  return String(text || "").toLowerCase().replace(/[\s_]+/g, " ");
}
