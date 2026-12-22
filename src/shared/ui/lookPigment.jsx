import React, { useRef, useState } from "react";
import { hexToHsv, hsvToHex, parsePigment, shadePosition } from "./lookHsv.js";
import "./lookPigment.css";

// Keyboard and assistive technology can adjust each axis independently.
// The same positions drive the two-dimensional pointer surface.
function Axis({ name, value, onMove }) {
  const level = Math.round(value);
  return <label className="tm-tone-axis">
    <input type="range" min="0" max="100" step="1" value={level}
      aria-label={name} aria-valuetext={level + " %"}
      onChange={event => onMove(Number(event.target.value))}/>
    <span aria-hidden="true">{name} {level} %</span>
  </label>;
}

export function LookPigment({ color, override, name, onPick, L }) {
  const [typing, setTyping] = useState(null);
  const [error, setError] = useState(false);
  const [point, setPoint] = useState(null);
  const before = useRef(override);
  // Preserve sub-pixel movements across the round-trip to 8-bit RGB. Undo,
  // palette changes and resets can still supply a different controlled color.
  const hsv = point?.hex === color ? point : hexToHsv(color, point ?? {});
  const hue = Math.round(hsv.h);

  function pick(hex, position) {
    setTyping(null);
    setError(false);
    setPoint({ ...position, hex });
    if (hex !== color) onPick(hex);
  }
  function move(change) {
    const next = { ...hsv, ...change };
    pick(hsvToHex(next), next);
  }
  function paint(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.height && rect.width) move(shadePosition(event, rect));
  }
  function finish() {
    if (typing === null) return;
    const hex = parsePigment(typing, true);
    if (hex) pick(hex, hexToHsv(hex, hsv));
    else { setError(true); setTyping(null); }
  }
  return <div className="tm-tone" role="group" aria-label={name}
    style={{ "--tone-hue": hsvToHex({ h: hsv.h, s: 100, v: 100 }), "--tone-ink": color }}>
    <div className="tm-tone-plane">
      <div className="tm-tone-paint" aria-hidden="true"
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          paint(event);
        }}
        onPointerMove={event => {
          if (event.isPrimary && event.currentTarget.hasPointerCapture(event.pointerId)) paint(event);
        }}>
        <span style={{ left: hsv.s + "%", top: (100 - hsv.v) + "%" }}/>
      </div>
      <Axis name={L("Sytost", "Saturation")} value={hsv.s} onMove={s => move({ s })}/>
      <Axis name={L("Jas", "Brightness")} value={hsv.v} onMove={v => move({ v })}/>
    </div>
    <input className="tm-tone-hue" type="range" min="0" max="360" step="1"
      aria-label={L("Odstín", "Hue")} value={hue} aria-valuetext={hue + "°"}
      onChange={event => move({ h: Number(event.target.value) })}/>
    <div className="tm-pigment">
      <label className="tm-color-pick">
        <span aria-hidden="true" style={{ backgroundColor: color }}/>
        <span>{L("Další barvy", "More colors")}</span>
        <input type="color" aria-label={L("Vybrat odstín pro ", "Pick color for ") + name} value={color}
          onChange={event => {
            const hex = event.target.value.toUpperCase();
            pick(hex, hexToHsv(hex, hsv));
          }}/>
      </label>
      <input className="tm-color-code" type="text" spellCheck={false} autoComplete="off" autoCorrect="off"
        aria-label={L("Kód barvy HEX pro ", "HEX code for ") + name} value={typing ?? color}
        onFocus={event => { before.current = override; event.currentTarget.select(); }}
        onBlur={finish}
        onKeyDown={event => {
          if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            if (typing !== null && before.current !== override) onPick(before.current);
            setTyping(null);
            setError(false);
          }
        }}
        onChange={event => {
          const value = event.target.value.toUpperCase();
          setTyping(value);
          setError(false);
          const hex = parsePigment(value);
          if (hex && hex !== color) onPick(hex);
        }}/>
    </div>
    {error && <p className="tm-look-hint" role="alert">
      {L("Neplatný kód. Zkus třeba #804C39.", "Invalid code. Try #804C39.")}
    </p>}
  </div>;
}
