// What a kind of mob is, in the words someone would search for it by. Keyed on
// the type the game reports, so a modded mob it has never heard of simply has
// none of these - it is still a "mob", and still found by its own type.
const GROUPS = {
  hostile: [
    "blaze", "bogged", "breeze", "camel_husk", "cave_spider", "creaking", "creeper", "drowned",
    "elder_guardian", "ender_dragon", "endermite", "evoker", "ghast", "guardian", "hoglin",
    "husk", "illusioner", "magma_cube", "parched", "phantom", "piglin_brute", "pillager",
    "ravager", "shulker", "silverfish", "skeleton", "slime", "spider", "stray", "vex",
    "vindicator", "warden", "witch", "wither", "wither_skeleton", "zoglin", "zombie",
    "zombie_nautilus", "zombie_villager",
  ],
  neutral: [
    "bee", "dolphin", "enderman", "goat", "iron_golem", "llama", "nautilus", "panda", "piglin",
    "polar_bear", "pufferfish", "trader_llama", "wolf", "zombified_piglin",
  ],
  passive: [
    "allay", "armadillo", "axolotl", "bat", "camel", "cat", "chicken", "cod", "copper_golem",
    "cow", "donkey", "fox", "frog", "glow_squid", "happy_ghast", "horse", "mooshroom", "mule",
    "ocelot", "parrot", "pig", "rabbit", "salmon", "sheep", "skeleton_horse", "sniffer",
    "snow_golem", "squid", "strider", "tadpole", "tropical_fish", "turtle", "villager",
    "wandering_trader", "zombie_horse",
  ],
  undead: [
    "bogged", "camel_husk", "drowned", "husk", "parched", "phantom", "skeleton",
    "skeleton_horse", "stray", "wither", "wither_skeleton", "zoglin", "zombie", "zombie_horse",
    "zombie_nautilus", "zombie_villager", "zombified_piglin",
  ],
  arthropod: ["bee", "cave_spider", "endermite", "silverfish", "spider"],
  aquatic: [
    "axolotl", "cod", "dolphin", "drowned", "elder_guardian", "glow_squid", "guardian",
    "nautilus", "pufferfish", "salmon", "squid", "tadpole", "tropical_fish", "turtle",
    "zombie_nautilus",
  ],
  flying: [
    "allay", "bat", "bee", "blaze", "breeze", "ender_dragon", "ghast", "happy_ghast", "parrot",
    "phantom", "vex", "wither",
  ],
  illager: ["evoker", "illusioner", "pillager", "vindicator"],
  raider: ["evoker", "illusioner", "pillager", "ravager", "vindicator", "witch"],
  nether: [
    "blaze", "ghast", "hoglin", "magma_cube", "piglin", "piglin_brute", "strider",
    "wither_skeleton", "zoglin", "zombified_piglin",
  ],
  end: ["ender_dragon", "enderman", "endermite", "shulker"],
  boss: ["ender_dragon", "wither"],
  golem: ["copper_golem", "iron_golem", "snow_golem"],
  tameable: [
    "camel", "cat", "donkey", "horse", "llama", "mule", "nautilus", "parrot", "trader_llama",
    "wolf",
  ],
  mount: [
    "camel", "camel_husk", "donkey", "happy_ghast", "horse", "llama", "mule", "nautilus", "pig",
    "skeleton_horse", "strider", "trader_llama", "zombie_horse", "zombie_nautilus",
  ],
  trader: ["villager", "wandering_trader"],
};

const BY_TYPE = {};
Object.entries(GROUPS).forEach(([tag, types]) => {
  types.forEach((type) => (BY_TYPE[type] ||= []).push(tag));
});

// The type as the game writes it, whichever way the sender spelled it
function typeKey(type) {
  return String(type || "").toLowerCase().replace(/^minecraft:/, "").replace(/[\s-]+/g, "_");
}

const truthy = (value) => value === true || value === "true";

// Everything it can be found by beyond its own name and type: what kind of
// mob it is, and a few things true of this one in particular
export function entityTags(entity) {
  const type = typeKey(entity.type);
  const player = type === "player";
  const details = entity.details || {};

  const tamed = truthy(details.tamed);
  // One already tamed is no longer there for the taking
  const kinds = (BY_TYPE[type] || []).filter((tag) => !(tamed && tag === "tameable"));

  // A dropped item or anything else is that, and none of what a mob can be.
  // Every item is named after what it is, so only anything else can be named.
  if (entity.kind === "item") {
    return ["item"];
  }
  if (entity.kind === "other") {
    return ["other", entity.name ? "named" : null].filter(Boolean);
  }

  return [
    player ? "player" : "mob",
    ...kinds,
    tamed ? "tamed" : null,
    truthy(details.baby) ? "baby" : null,
    !player && entity.name ? "named" : null,
  ].filter(Boolean);
}
