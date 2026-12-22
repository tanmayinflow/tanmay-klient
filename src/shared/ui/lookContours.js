// All shape layers use the same coordinate system. The first path is
// the exact lower edge of the header and the only edge mirrored on the dock.
const single = "M0 414 C55 411 76 412 110 423 S149 428 174 439 C237 466 255 483 332 483 S467 449 549 439 C595 434 677 431 712 429 S776 402 820 395 S914 397 960 399";
// Give the lower pen a little clearance at the former crossing near x=660.
const [double, lower] = [
  "M0 287 C31 272 53 268 83 291 S139 324 169 309 S232 303 264 331 S311 340 336 354 S380 390 410 382 S433 376 455 372 S493 345 522 348 S561 370 579 378 S624 388 645 406 S690 412 713 406 S735 392 762 389 S795 379 821 358 S868 350 889 326 S922 311 960 287",
  "M0 385 C34 359 55 347 80 344 S107 358 134 351 S164 340 184 353 S207 366 220 370 S241 406 264 415 S293 442 309 447 S324 472 352 477 S383 479 399 486 S434 506 452 506 S492 488 520 463 S543 435 574 435 S601 437 633 433 S658 428 683 437 S716 453 744 461 S771 450 809 438 S843 443 876 443 S913 446 930 458 S951 461 960 465",
];

const wave = "M0 48C94 12 186 14 287 53S478 97 600 51S796 9 960 60";
// Keep the stored ridge key. Windward slopes run into short, steeper
// slip faces. The finer, tapering pen marks only sit below the skyline.
const dunes = "M0 45C121 49 201 16 293 16C372 16 392 56 524 56C646 56 682 9 793 9C860 9 891 28 960 32";
const sand = [
  "M0 78C166 78 258 26 314 21C355 17 388 52 445 63C377 51 352 21 314 24C242 30 170 80 0 80Z",
  "M150 80C248 65 290 39 320 33C276 46 250 66 150 80Z",
  "M462 75C657 91 742 21 806 17C856 14 898 57 960 59V62C892 58 855 16 806 20C742 25 651 93 462 75Z",
  "M669 77C742 62 773 31 810 29C777 33 744 65 669 77Z",
].join("");

// Mould-made paper has quiet stretches with clumps of fibres. Correlate
// neighbouring points, then let a few fine wisps escape the deckle.
function tornPaper() {
  let seed = 41;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  let path = "M0 25", fringe = "", roughness = 0;
  for (let x = 0; x < 960;) {
    const clump = .5 + .5 * Math.sin(x / 31 + Math.sin(x / 17) + .4);
    x = Math.min(960, x + 1 + Math.floor(noise() * (6 - 4 * clump)));
    roughness = roughness * .77 + (noise() - .5) * (1.2 + 5.2 * clump);
    const y = Math.round(25 + 6 * Math.sin(x / 99) - 2.4 * Math.sin(x / 40) +
      1.1 * Math.sin(x / 13) + roughness);
    path += "L" + x + " " + y;
    if (clump > .52 && noise() < .36) {
      const length = 2 + Math.floor(noise() * 8);
      const fall = 1 + Math.floor(noise() * 6);
      fringe += "M" + x + " " + y + "q2 3 " + length + " " + fall;
    }
  }
  return { top: path, fringe };
}

export const CONTOURS = Object.freeze({
  single: { top: single, y: 375, height: 160, size: "clamp(16px, 7.36vw, 30px)", sample: "7.36cqw" },
  double: { top: double, extra: lower, y: 250, height: 280, size: "clamp(24px, 12.9vw, 54px)", sample: "12.9cqw" },
  wave: { top: wave, y: 0, height: 106, size: "clamp(24px, 9.5vw, 48px)", sample: "9.5cqw" },
  ridge: { top: dunes, sand, y: 0, height: 94, size: "clamp(28px, 10vw, 52px)", sample: "10cqw" },
  deckle: { ...tornPaper(), y: 0, height: 52, size: "clamp(14px, 5vw, 23px)", sample: "5cqw" },
});
export const LOOK_LINES = Object.freeze(["terrain", "double", "single", "wave", "ridge", "deckle", "none"]);

export function contourMasks({ top, extra = "", fringe, sand, y, height }) {
  function mask(path, attrs, detail = "") {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ' + y + ' 960 ' + height +
      '" preserveAspectRatio="none"><path d="' + path + '" ' + attrs + '/>' + detail + '</svg>';
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
  }
  const nib = 'fill="none" stroke="black" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"';
  const fibres = fringe ? '<path d="' + fringe + '" ' + nib + ' stroke-width=".7" opacity=".42"/>' : "";
  const detail = fringe
    ? '<path d="' + top + '" ' + nib + ' stroke-width="2.7" opacity=".11"/>' + fibres
    : sand ? '<path d="' + sand + '" fill="black" opacity=".72"/>' : "";
  const pen = fringe ? 'stroke-width=".8" opacity=".5"' : sand ? 'stroke-width="1.1"' : 'stroke-width="1.25"';
  return {
    stroke: mask(top + extra, nib + " " + pen, detail),
    cap: mask(top + "V" + y + "H0Z", 'fill="black"', fibres),
  };
}

export function contourCss() {
  const vars = [
    '--look-mask-terrain:url("/media/landscape/training-terrain-ink.svg?v=contour4")',
    '--look-cap-terrain:url("/media/landscape/training-terrain-cap.svg?v=contour4")',
  ];
  for (const [name, shape] of Object.entries(CONTOURS)) {
    const pair = contourMasks(shape);
    vars.push("--look-mask-" + name + ":" + pair.stroke, "--look-cap-" + name + ":" + pair.cap);
  }
  return ":root{" + vars.join(";") + "}";
}

export function contourVars({ line, fill, dockEdge }) {
  const shape = CONTOURS[line];
  const terrain = line === "terrain";
  const glass = terrain && fill !== "none";
  const dock = dockEdge === "match" ? line : dockEdge;
  return {
    "--look-ridge-height": shape?.size || (glass ? "clamp(74px, 22vw, 100px)" : terrain ? "clamp(40px, 15.63vw, 70px)" : "0px"),
    "--look-sample-height": shape?.sample || (glass ? "min(22cqw, 74px)" : terrain ? "15.63cqw" : "0px"),
    "--look-contour-ink": line === "none" ? "none" : "var(--look-mask-" + line + ")",
    "--look-contour-cap": line === "none" ? "none" : "var(--look-cap-" + line + ")",
    "--look-dock-cap": dock && LOOK_LINES.includes(dock) && dock !== "none" ? "var(--look-cap-" + dock + ")" : "none",
    "--look-dock-rise": dock === "deckle" ? "12px" : dock === "none" || dock === "straight" ? "0px" : "18px",
  };
}
