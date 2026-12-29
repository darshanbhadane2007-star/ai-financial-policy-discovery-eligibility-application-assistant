---
version: alpha
name: Myscheme
description: |
  myScheme civic design system tokens adopted for SchemeGuide.
  Note: The original extraction (2026-12-29) captured browser-default
  fallback styles (Times New Roman, #0000EE link blue, 2px outset buttons,
  58x70px button box) alongside real myScheme emerald tokens (#059669 / #047857).
  SchemeGuide applies the civic palette, flat color blocking, sharp 0px radius,
  and derived dark theme while keeping modern accessible typography (Geist /
  Plus Jakarta Sans + JetBrains Mono) and properly sized interactive controls.
source:
  url: "https://www.myscheme.gov.in/"
  pagesAnalyzed: 6
  extractedAt: 2026-12-29
  tokensMeasured: true
colors:
  primary: "#EFEFEF"
  link: "#0000EE"
  on-primary: "#000000"
  ink: "#000000"
  hairline: "#059669"
  hover: "#047857"
rounded:
  none: 0px
spacing:
  xxs: 4px
  xs: 8px
  sm: 16px
  md: 40px
borderWidths:
  thin: 2px
elevationStrategy: color-blocking
themes:
  derived: dark
  light:
    bg: "#FFFFFF"
    surface: "#F7F7F7"
    surfaceRaised: "#EDEDED"
    text: "#000000"
    textMuted: "#595959"
    border: "#059669"
    accent: "#0000EE"
    accentFg: "#FFFFFF"
    focusRing: "#0000EE"
  dark:
    bg: "#090916"
    surface: "#181824"
    surfaceRaised: "#242430"
    text: "#F5F5FE"
    textMuted: "#9B9BA6"
    border: "#30303B"
    accent: "#6969FF"
    accentFg: "#000000"
    focusRing: "#4141FF"
---

# Design System Inspired by myScheme

Applied in `src/index.css` (`@theme`, `:root`, and `.dark`) and verified with `scripts/check-contrast.js`:

- **Light palette (color blocking, flat):** `#FFFFFF` canvas, `#F7F7F7` surface, `#EDEDED` raised/sunken surface, `#000000` ink, `#595959` muted ink (`7.00:1` on white), `#059669` hairline border (`3.77:1` on white), `#047857` brand/hover emerald (`5.48:1` on white), `#0000EE` link blue (`9.40:1` on white).
- **Dark palette (`themes.dark`):** `#090916` bg, `#181824` surface, `#242430` raised surface, `#F5F5FE` text, `#9B9BA6` muted text, `#30303B` border, `#6969FF` accent, `#4141FF` focus ring.
- **Shape & elevation:** Sharp rectilinear `--radius: 0px` and flat color blocking (no heavy drop shadows).
- **Typography note:** Raw extraction reported browser-default `Times New Roman` / `Arial` / `2px outset` button borders; SchemeGuide intentionally keeps modern accessible sans/mono typography (`Plus Jakarta Sans` / `Geist Variable` + `JetBrains Mono`) and standard button geometry so existing layouts remain readable and responsive.
