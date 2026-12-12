// Keys common to all appearance presets. Some themes also provide custom fonts.
type ColorToken =
  | "shadowInk" | "background" | "navigation" | "surface" | "surfaceRaised" | "elevatedSurface"
  | "surfaceMuted" | "card" | "documentSurface" | "overlay" | "text" | "heading" | "textSecondary"
  | "textMuted" | "textDisabled" | "placeholder" | "placeholderText" | "placeholderStrong"
  | "border" | "borderStrong" | "borderSoft" | "interactiveAccent" | "interactiveAccentHover"
  | "interactiveAccentPressed" | "interactiveOnAccent" | "selectionSurface" | "selectionText"
  | "focusRing" | "link" | "linkHover" | "brandCopper" | "brandLinen" | "brandForest"
  | "atlasFrame" | "atlasBorder" | "successFg" | "successBg" | "warningFg" | "warningBg"
  | "errorFg" | "errorBg" | "infoFg" | "infoBg" | "chart1" | "chart2" | "chart3" | "chart4"
  | "chart5" | "chart6" | "chartSurface" | "grid" | "axis" | "bg" | "bgSidebar" | "textSec"
  | "accent" | "accentInk" | "onAccent" | "sage" | "sand" | "inkSand" | "danger" | "info"
  | "success" | "warning" | "cardHover" | "callout" | "tableHead" | "sheet" | "sheetHover"
  | "activeNav" | "hero" | "heroInk" | "heroInkSoft" | "heroLine" | "shadow" | "shadowLift"
  | "shadowPop" | "shadowSheet" | "shadowDrag" | "divider" | "scrim" | "navText" | "navHeading"
  | "navTextSec" | "navKicker" | "navIcon" | "navMuted" | "navAccent" | "navAccentInk"
  | "navActiveBg" | "navHairline" | "navBorder" | "dockBg" | "frameOuter" | "frameInner"
  | "frameRail" | "frameHighlight";
type OptionalToken = "material" | "scanline" | "frameGlow" | "fontDisplay" | "fontLogo" | "fontBody" | "fontTag";
export type ThemeContextValue = {
  t: Readonly<Record<ColorToken, string> & Record<"mode" | "polarity", "light" | "dark"> &
    Partial<Record<OptionalToken, string>>>;
  tags: Readonly<Record<string, { bg: string, fg: string }>>;
  appearanceId?: string;
};
