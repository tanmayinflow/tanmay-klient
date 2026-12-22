import React, { useState } from "react";
import { sourceArtwork } from "../product/sourceArtwork.js";

// A failed cover only changes presentation. User uploads and source records stay intact.
export function SourceCover({ src, entry, category, type, ...props }) {
  const { art, fallback } = sourceArtwork(entry || { category, type });
  return <CoverImage key={JSON.stringify([src, art, fallback])} src={src} art={art} fallback={fallback} {...props} />;
}

// The crane, portrait, door and chair have wide transparent margins.
// Expand only horizontally; the frame still contains the entire drawing.
function artInset(image, variant) {
  const row = variant === "row";
  const pad = row ? "1px" : variant === "gallery" ? "8px" : "5px";
  if (/\/(animation|biography|thriller|film)-v/.test(image)) return pad + " " + (row ? "-22%" : "-15%");
  return row ? "1px" : variant === "gallery" ? "8px 10px" : "5px";
}

function CoverImage({ src, art, fallback, theme, glyph: Glyph, variant = "gallery" }) {
  const [failed, setFailed] = useState(0);
  const image = [src, art, fallback].filter(Boolean)[failed];
  const real = !!src && failed === 0;
  const small = variant === "row";
  const shelf = variant === "shelf";
  const shadow = "0 2px 5px rgba(0,0,0,.18)";
  const ink = `var(--land-art-ink, ${theme.textSec || theme.text || "currentColor"})`;
  const mask = image ? `url("${image}") center / contain no-repeat` : undefined;
  const fine = small || /\/(animation|science|comedy|poetry|movement|flow)-v/.test(image);
  const fail = () => setFailed(failed + 1);
  return (
    <span data-source-cover={real ? "real" : !image ? "medium" : image === art ? "category" : "type"} data-source-art={!real && image ? "theme-ink" : undefined}
      style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", width: "100%", height: "100%", overflow: shelf && real ? "visible" : "hidden",
        background: shelf && real ? "transparent" : theme.callout,
        ...(shelf && !real ? { borderRadius: 2, boxShadow: shadow } : {}) }}>
      {real ? <img key={image} src={image} alt="" loading={variant === "detail" ? "eager" : "lazy"} decoding="async" onError={fail}
        onLoad={({currentTarget:img}) => { if (img.naturalWidth <= 1 || img.naturalHeight <= 1) fail(); }}
        style={{ display: "block", width: "100%", height: "100%", objectFit: "contain", opacity: 1,
          ...(shelf ? { width: "auto", height: "auto", maxWidth: "100%", maxHeight: "100%", borderRadius: 2, boxShadow: shadow } : {}) }} />
      : image ? <span key={image} aria-hidden="true" style={{ position:"absolute", inset:artInset(image,variant), pointerEvents:"none" }}>
        {/* The print underneath stays visible if Safari loses its mask. Both layers share one frame. */}
        <img src={image} alt="" decoding="async" onError={fail}
          style={{ display:"block", width:"100%", height:"100%", objectFit:"contain", opacity:fine ? .72 : .38,
            filter:theme.mode === "dark" ? "brightness(0) invert(1)" : undefined }}/>
        <span style={{ position:"absolute", inset:0, background:ink, mask, WebkitMask:mask }} />
      </span> : Glyph && <span style={{ display: "inline-flex", color: theme.textMuted }}><Glyph size={small ? 19 : 32} /></span>}
    </span>
  );
}
