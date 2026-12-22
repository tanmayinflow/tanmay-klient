import React, { useRef } from "react";

export function Choices({ label, options, value, onChange, kind, render }) {
  const refs = useRef([]);
  const focused = Math.max(0, options.findIndex(([id]) => id === value));
  function move(e, i) {
    const n = options.length;
    const step = { tiles: 3, line: 3, surfaces: 2, texture: 3, dockEdge: 2, palette: 6 }[kind] || 1;
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + step, ArrowUp: i - step, Home: 0, End: n - 1 }[e.key];
    if (typeof next !== "number") return;
    e.preventDefault();
    const j = (next + n) % n;
    onChange(options[j][0]);
    refs.current[j]?.focus();
  }
  return <div className={"tm-choice tm-choice-" + kind} role="radiogroup" aria-label={label}>
    {options.map(([id, name], i) => <button key={id} type="button" role="radio" aria-label={name}
      aria-checked={value === id} tabIndex={i === focused ? 0 : -1}
      ref={el => { refs.current[i] = el; }} onKeyDown={e => move(e, i)} onClick={() => onChange(id)}>
      {render ? render(id, name, value === id) : name}
    </button>)}
  </div>;
}
