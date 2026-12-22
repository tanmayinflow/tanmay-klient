import React, { useEffect, useRef, useState } from "react";
import { davidInk, davidSources, shortsOpacity } from "./davidArt.js";

const plane = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain" };

function maskFor(src, boost = false) {
  const mask = 'url("' + src + '") center / contain no-repeat';
  return boost ? mask + ", " + mask : mask;
}

// Keep the third layer optional. A missing skin mask (e.g. offline) must
// never hide a drawing that already has its original ink and shorts.
function DavidLayers({ sources, size, fluid, dark, alt, fallback, boost }) {
  const frame = useRef(null);
  const [ready, setReady] = useState(0);
  const [bodyReady, setBodyReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (failed) {
      const retry = () => { setReady(0); setBodyReady(false); setFailed(false); };
      window.addEventListener("online", retry);
      return () => window.removeEventListener("online", retry);
    }
    if (ready === 3 || !fallback) return;
    // Lazy images below the fold must not time out before the card is visible.
    let timer;
    const watch = active => {
      clearTimeout(timer);
      if (active) timer = setTimeout(() => setFailed(true), 12000);
    };
    const observer = typeof IntersectionObserver === "undefined" ? null
      : new IntersectionObserver(([entry]) => watch(entry.isIntersecting));
    if (observer) observer.observe(frame.current);
    else if (ready) watch(true);
    return () => { clearTimeout(timer); observer?.disconnect(); };
  }, [failed, ready, !!fallback]);
  if (failed) return fallback;
  const visible = ready === 3;
  const supportsMask = typeof CSS !== "undefined" &&
    (CSS.supports("mask-image", 'url("")') || CSS.supports("-webkit-mask-image", 'url("")'));
  const tint = visible && supportsMask;
  const skin = supportsMask && sources.ink.replace(/^\/media\/david\/(v[134])\/([a-z0-9_-]+)-ink-(256|960)\.webp$/,
    "/media/david/skin-v2/$1-$2-skin-$3.webp");
  const filled = tint && bodyReady;
  const bodyMask = filled && maskFor(skin);
  const inkMask = maskFor(sources.ink, boost);
  return <span ref={frame} role={visible ? "img" : undefined} aria-label={visible ? alt : undefined}
    style={{ display: "block", position: "relative", width: fluid ? "100%" : size, maxWidth: "100%", aspectRatio: "1 / 1" }}>
    {["shorts", "ink"].map((layer, i) => {
      const src = sources[layer];
      const fabric = filled && layer === "shorts";
      const opacity = layer === "ink" ? 1 : fabric ? "var(--look-body-shorts-opacity, 0.75)"
        : "var(--look-shorts-opacity, " + shortsOpacity(dark) + ")";
      // Reinforce only partially covered pixels at list sizes, without widening the silhouette.
      const mask = layer === "ink" ? inkMask : maskFor(src);
      return <React.Fragment key={src}>
        <img crossOrigin="anonymous" src={src} width={size} height={size} loading="lazy" decoding="async" alt="" aria-hidden="true"
          draggable={false} onLoad={() => setReady(flags => flags | (1 << i))} onError={() => setFailed(true)}
          style={{ ...plane, opacity: visible && !tint ? opacity : 0, filter: !tint && !dark ? "brightness(0)" : undefined }}/>
        {tint && <span aria-hidden="true" style={{ ...plane, mask, WebkitMask: mask, opacity,
          backgroundColor: fabric ? "var(--look-body-shorts, #292620)" : "var(--look-exercise-" + layer + ", " + davidInk(dark) + ")" }}/>}
      </React.Fragment>;
    })}
    {skin && skin !== sources.ink && <img crossOrigin="anonymous" src={skin} width={size} height={size}
      loading="lazy" decoding="async" alt="" aria-hidden="true" draggable={false} style={{ ...plane, opacity: 0 }}
      onLoad={() => setBodyReady(true)} onError={() => setBodyReady(false)}/>}
    {/* Keep the equipment and outer contour in the paper's ink. Only the
        interior needs contrast against the fixed skin tone at night. */}
    {filled && <span aria-hidden="true" style={{ ...plane, mask: bodyMask, WebkitMask: bodyMask,
      backgroundColor: "var(--look-body-fill, #E5DCCD)", opacity: "var(--look-body-opacity, 1)" }}>
      <span style={{ ...plane, mask: inkMask, WebkitMask: inkMask, backgroundColor: "var(--look-body-ink, #292620)" }}/>
    </span>}
  </span>;
}

export function DavidExerciseImage({ art, alt = "", size = 120, fluid = false, dark = false, fallback = null }) {
  const sources = davidSources(art, size, fluid);
  // The original squat thumbnail is already optically weighted in the source.
  const boost = !fluid && (size <= 80 ? !art.weightedThumb : size > 128 && size <= 192);
  return <DavidLayers key={sources.ink} sources={sources} size={size} fluid={fluid} dark={dark} alt={alt} fallback={fallback} boost={boost}/>;
}
