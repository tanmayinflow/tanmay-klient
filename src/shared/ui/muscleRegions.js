// David • 1024 × 1536. Paths use absolute coordinate pairs, mirrored
// within each view. Deep structures are approximate surface projections.
const AXES = { front: 257, back: 761 };
const pair = (side, d) => {
  let coordinate = 0;
  const mirrored = d.replace(/-?\d+(?:\.\d+)?/g, value =>
    ++coordinate % 2 ? String(2 * AXES[side] - Number(value)) : value);
  return [{ side, d }, { side, d: mirrored }];
};

export const MUSCLE_REGION_META = {
  width: 1024, height: 1536, viewBox: "-10 -5 1044 1470", axes: AXES,
  throughClothing: ["qua", "ham", "glu", "add", "hipflex"],
  surfaceProjection: ["hipflex", "rcuff", "upb", "tibpost", "foot"],
  reference: "david-muscles-2026-12-15",
  anatomySources: [
    "https://openstax.org/books/anatomy-and-physiology-2e/pages/11-5-muscles-of-the-pectoral-girdle-and-upper-limbs",
    "https://openstax.org/books/anatomy-and-physiology-2e/pages/11-6-appendicular-muscles-of-the-pelvic-girdle-and-lower-limbs",
  ],
};

export const MUSCLE_REGIONS = {
  // Three visible quadriceps bellies share one assignment. The ink layer
  // separates them even when a whole muscle group is highlighted.
  qua: pair("front", "M148 646 Q132 672 128 740 C123 822 137 914 161 948 Q169 962 186 962 C206 962 209 984 221 983 C238 980 236 923 236 902 C234 833 210 755 183 694 Z"),
  add: pair("front", "M187 690 C205 700 238 723 250 746 Q257 793 240 867 Q234 798 209 745 Z"),
  hipflex: pair("front", "M163 565 Q190 577 199 598 C205 620 212 641 219 675 L238 725 Q208 697 179 653 Q167 629 160 604 Z"),
  ham: pair("back", "M628 758 Q688 777 749 766 C750 809 732 862 735 914 Q739 966 720 1019 C707 1009 675 995 660 1017 C666 960 634 917 628 845 Q623 807 628 758 Z"),
  glu: pair("back", "M669 590 C681 586 709 604 735 618 Q756 634 758 676 L758 711 C743 762 665 753 629 733 C640 674 655 612 669 590 Z"),
  cal: pair("back", "M668 1023 C643 1064 630 1104 632 1150 Q632 1184 658 1240 L681 1180 L701 1247 C736 1182 737 1125 705 1035 Q692 1013 668 1023 Z"),
  tib: pair("front", "M163 1068 C147 1104 143 1149 152 1192 L176 1319 C179 1273 164 1208 168 1155 Q173 1100 163 1068 Z"),
  fib: pair("front", "M152 1052 C132 1108 129 1166 146 1215 L156 1284 C157 1235 145 1204 144 1162 Q142 1115 157 1072 Z"),
  tibpost: pair("back", "M699 1084 C718 1118 722 1152 711 1193 Q698 1253 701 1308 L710 1360 L697 1365 C687 1324 692 1270 696 1217 Q701 1166 689 1125 Z"),
  foot: pair("front", "M175 1365 Q161 1378 151 1407 L137 1424 Q169 1432 204 1423 Q208 1385 194 1361 Z"),
  abs: pair("front", "M250 395 C240 404 202 416 203 453 Q205 494 214 536 C217 573 229 613 236 620 L254 622 L254 405 Z"),
  obl: pair("front", "M156 454 Q179 473 202 510 L210 551 Q215 594 227 619 Q201 615 195 593 C190 573 166 573 166 551 Q172 517 169 499 Z"),
  serr: pair("front", "M145 383 Q153 393 170 398 L185 411 L169 410 L196 433 L177 428 L201 455 L202 476 Q182 462 172 443 L171 455 C155 437 146 417 145 383 Z"),
  che: pair("front", "M168 287 Q215 278 246 306 C257 319 255 364 246 379 Q230 399 184 397 C154 397 138 371 130 351 Q144 317 168 287 Z"),
  low: pair("back", "M741 459 Q754 483 757 522 L757 608 L740 606 Q735 573 722 550 C738 522 745 504 741 459 Z"),
  // Keep the broad scapular region distinct from the lateral back.
  upb: pair("back", "M657 300 Q690 281 705 301 C704 352 711 380 721 402 L731 446 C702 429 648 438 640 399 Q672 399 685 381 Q683 345 643 335 Z"),
  lat: pair("back", "M644 414 C663 450 716 423 734 487 C740 517 722 532 719 550 L733 596 C707 578 688 559 685 531 C686 498 656 474 644 414 Z"),
  tra: pair("back", "M740 211 Q720 246 655 276 C679 282 703 291 701 313 Q702 348 715 377 C739 411 749 458 758 514 L759 279 Z"),
  sho: [
    ...pair("front", "M162 286 Q144 275 120 284 C86 297 71 342 89 394 Q98 374 127 353 C131 333 152 312 162 297 Z"),
    ...pair("back", "M665 292 C609 257 566 319 587 386 Q591 379 623 357 Q644 334 665 303 Z"),
  ],
  bic: pair("front", "M127 357 C97 370 81 441 89 488 Q92 521 116 490 C137 451 140 389 127 357 Z"),
  tri: pair("back", "M622 360 Q578 384 581 441 Q583 471 578 508 Q593 502 603 516 C616 477 641 433 638 411 Z"),
  fore: [
    ...pair("front", "M72 489 C36 537 58 603 42 681 L75 686 Q79 647 99 600 Q117 568 111 517 Q91 542 72 489 Z"),
    ...pair("back", "M568 499 C533 561 565 592 543 681 L577 687 Q580 646 602 599 C612 571 608 552 613 528 Q589 536 568 499 Z"),
  ],
  rcuff: [
    ...pair("front", "M143 332 Q130 344 134 356 L150 374 Q159 352 143 332 Z"),
    ...pair("back", "M636 341 C653 341 680 352 688 384 Q640 403 626 358 Z"),
  ],
  neck: [
    ...pair("front", "M215 179 C215 219 212 245 237 265 L248 268 Q227 216 227 188 Z"),
    ...pair("back", "M716 185 Q717 214 714 230 Q735 212 738 187 Z"),
  ],
};
