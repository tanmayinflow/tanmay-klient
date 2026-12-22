// Index only reviewed poses. If an exercise is re-audited, the new reference
// takes precedence until its David replacement is checked against it again.
export const DAVID_ART = Object.freeze({
  drep: {
    base: "/media/david/v1/drep",
    weightedThumb: true,
    replaces: "33f300720049884d779069374b7a25c546bf88b1ec95fb05e3b101cd7ee1eab9",
  },
  pullup: {
    base: "/media/david/v1/pullup",
    replaces: "c2b2c8e12be5a5f9c5df86aa4ff17e0f8516b2a1aa8f628f21de1ca70e385161",
  },
  abwheel: {
    base: "/media/david/v1/abwheel",
    replaces: "619100e9b170be6aaee7d5b835923765223c7adde24d2fdfa291a6361b033a10",
  },
  an_splitsquat: {
    base: "/media/david/v1/an_splitsquat",
    replaces: "9fda77073e200ba2acab20f45dbef72aaf7fa69b713b9b3432387fbf2057ba66",
  },
});

export function davidFor(entry, registry = DAVID_ART) {
  if (!entry?.unified || entry.suppress || entry.custom || !registry || !Object.hasOwn(registry, entry.appId)) return null;
  if (entry.atlasId && entry.atlasId !== entry.appId) return null;
  const art = registry[entry.appId];
  return art?.replaces && entry.sourceSha256 === art.replaces && entry.primary?.sourceSha256 === art.replaces ? art : null;
}

export function davidSources(art, size, fluid) {
  const suffix = fluid || size > 128 ? "960.webp" : "256.webp";
  return { ink: art.base + "-ink-" + suffix, shorts: art.base + "-shorts-" + suffix };
}

export const davidInk = dark => dark ? "#FBF1DB" : "#292620";
export const shortsOpacity = dark => dark ? 0.60 : 0.75;
