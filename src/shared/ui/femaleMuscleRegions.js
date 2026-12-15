// Venus • 1024 × 1536. Paths use absolute coordinate pairs, mirrored
// within each view. Deep structures are approximate surface projections.
const AXES = { front: 255.5, back: 767.5 };
const pair = (side, d) => {
  let coordinate = 0;
  const mirrored = d.replace(/-?\d+(?:\.\d+)?/g, value =>
    ++coordinate % 2 ? String(2 * AXES[side] - Number(value)) : value);
  return [{ side, d }, { side, d: mirrored }];
};

export const FEMALE_MUSCLE_REGION_META = {
  width: 1024, height: 1536, viewBox: "-10 -5 1044 1470", axes: AXES,
  throughClothing: ["qua", "ham", "glu", "add", "hipflex", "che", "serr", "upb", "lat", "tra"],
  surfaceProjection: ["hipflex", "rcuff", "upb", "tibpost", "foot"],
  reference: "venus-muscles-2026-12-15",
  anatomySources: [
    "https://openstax.org/books/anatomy-and-physiology-2e/pages/11-5-muscles-of-the-pectoral-girdle-and-upper-limbs",
    "https://openstax.org/books/anatomy-and-physiology-2e/pages/11-6-appendicular-muscles-of-the-pelvic-girdle-and-lower-limbs",
  ],
};

export const FEMALE_MUSCLE_REGIONS = {
  qua: pair("front", "M148 665 C126 689 116 729 119 784 C123 850 143 932 167 959 C176 975 197 961 217 983 C239 1002 240 947 236 895 Q225 778 191 710 Z"),
  add: pair("front", "M186 700 C211 715 233 724 247 746 Q257 788 243 865 C236 800 205 753 186 700 Z"),
  hipflex: pair("front", "M170 580 Q192 591 205 622 C212 642 227 702 241 730 Q202 696 184 661 Q165 628 161 593 Z"),
  ham: pair("back", "M633 761 Q696 780 750 767 Q762 796 751 866 C744 932 761 954 733 1021 C712 995 678 997 675 1027 C673 977 653 917 643 864 Q631 814 633 761 Z"),
  glu: pair("back", "M678 585 Q737 574 760 650 Q766 683 765 716 C743 767 660 751 627 739 C633 685 647 616 678 585 Z"),
  cal: pair("back", "M683 1037 Q615 1139 682 1251 L705 1186 L720 1245 C753 1182 750 1119 725 1043 Q708 1022 683 1037 Z"),
  tib: pair("front", "M169 1064 C151 1112 156 1164 170 1217 L196 1321 Q179 1222 181 1141 Q183 1105 169 1064 Z"),
  fib: pair("front", "M162 1051 Q124 1148 165 1232 L175 1285 C175 1231 139 1166 165 1064 Z"),
  tibpost: pair("back", "M721 1093 Q745 1142 726 1215 L722 1309 Q736 1353 729 1364 L716 1368 Q705 1317 715 1220 Q722 1149 709 1129 Z"),
  foot: pair("front", "M184 1361 Q173 1397 155 1419 Q180 1433 219 1420 Q225 1395 207 1359 Z"),
  abs: pair("front", "M250 424 C224 440 201 457 209 497 L218 556 Q229 612 236 639 L252 640 L252 433 Z"),
  obl: pair("front", "M176 501 L208 522 Q220 560 220 591 L230 637 L213 636 Q195 597 169 580 Q188 548 176 501 Z"),
  serr: pair("front", "M151 390 L170 405 L185 430 L172 427 L199 459 L183 454 L203 485 L189 478 L208 514 Q185 502 170 482 C159 453 151 427 151 390 Z"),
  che: pair("front", "M177 304 C194 298 228 300 246 319 Q259 353 247 387 C221 412 176 414 159 393 Q144 393 137 360 Q157 322 177 304 Z"),
  low: pair("back", "M744 462 Q760 494 764 543 L764 626 L747 626 Q741 586 727 548 Q744 494 744 462 Z"),
  upb: pair("back", "M683 304 Q705 295 709 314 C705 360 727 402 745 439 C704 438 672 423 659 393 Q681 409 702 400 Q711 357 663 346 Z"),
  lat: pair("back", "M666 410 C677 442 717 433 741 470 Q748 500 724 542 L735 589 Q691 568 695 524 C690 489 673 465 666 410 Z"),
  tra: pair("back", "M746 221 Q727 264 674 284 Q710 279 712 327 C716 381 754 413 765 513 L765 288 Z"),
  sho: [
    ...pair("front", "M176 296 Q135 277 107 314 C93 340 93 377 102 397 Q103 385 135 364 Q151 334 176 320 Z"),
    ...pair("back", "M684 298 C629 270 589 343 608 397 Q618 386 647 362 Q670 338 684 321 Z"),
  ],
  bic: pair("front", "M134 367 C103 391 82 500 105 510 Q134 503 144 428 Q148 393 134 367 Z"),
  tri: pair("back", "M646 365 Q589 399 601 459 L604 510 Q627 508 629 519 C646 481 663 443 660 416 Z"),
  fore: [
    ...pair("front", "M84 502 C39 580 65 583 37 696 L72 703 Q84 651 107 602 Q121 569 123 526 Q97 548 84 502 Z"),
    ...pair("back", "M599 511 C551 575 577 598 552 698 L579 702 Q585 655 612 608 Q631 565 628 544 Q597 558 599 511 Z"),
  ],
  rcuff: [
    ...pair("front", "M149 343 L137 363 L152 384 Q169 361 149 343 Z"),
    ...pair("back", "M658 348 C688 346 708 372 704 399 Q669 407 648 364 Z"),
  ],
  neck: [
    ...pair("front", "M216 199 C222 229 214 270 243 288 L249 288 Q232 233 234 212 Z"),
    ...pair("back", "M728 198 L729 246 Q748 223 750 201 Z"),
  ],
};
