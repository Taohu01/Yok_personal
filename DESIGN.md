---
name: yok สมุดงาน
description: A Thai back-office work notebook for one phone-shop owner, kept like a garden notebook in a forest cabin.
colors:
  cover: "#3f5d34"
  cover-2: "#36512c"
  cover-3: "#2c4425"
  cover-deep: "#3a5530"
  cover-ink: "#f7f2e1"
  cover-mute: "#cdd6b8"
  sage: "#7f9a62"
  sage-soft: "#dfe6cc"
  tip-moss: "#557244"
  gold: "#e9b949"
  gold-soft: "#f8edc6"
  gold-deep: "#6e5210"
  wood: "#9a6a3c"
  wood-plank-low: "#8e5d2f"
  wood-deep: "#6f4724"
  wood-lettering: "#fdf3dc"
  page: "#e6e8d4"
  seam-page: "#cdd0b6"
  on-page-mute: "#545440"
  leaf: "#fbf8ee"
  paper: "#fffdf6"
  wash: "#f1ecdb"
  wash-deep: "#e8e0c9"
  seam: "#ddd4ba"
  seam-soft: "#ebe4cf"
  ink: "#2d2f22"
  mute: "#5b5946"
  faint: "#6e6b56"
  used: "#e2ead0"
  ok: "#3c6b2c"
  ok-soft: "#e2ecd0"
  warn: "#7a4f00"
  danger: "#a12a1f"
  danger-soft: "#f8e4dc"
typography:
  display:
    fontFamily: "Noto Sans Thai Looped, Anuphan, Leelawadee UI, sans-serif"
    fontSize: "36px"
    fontWeight: 700
    lineHeight: 1.25
  display-sm:
    fontFamily: "Noto Sans Thai Looped, Anuphan, Leelawadee UI, sans-serif"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.25
  headline:
    fontFamily: "Noto Sans Thai Looped, Anuphan, Leelawadee UI, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.25
  headline-sm:
    fontFamily: "Noto Sans Thai Looped, Anuphan, Leelawadee UI, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.25
  wordmark:
    fontFamily: "Noto Sans Thai Looped, Anuphan, Leelawadee UI, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.1
  title:
    fontFamily: "Noto Sans Thai Looped, Anuphan, Leelawadee UI, sans-serif"
    fontSize: "19px"
    fontWeight: 700
    lineHeight: 1.4
  title-sm:
    fontFamily: "Noto Sans Thai Looped, Anuphan, Leelawadee UI, sans-serif"
    fontSize: "17px"
    fontWeight: 700
    lineHeight: 1.4
  calendar-day:
    fontFamily: "Anuphan, Leelawadee UI, Tahoma, sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: 1
    fontFeature: "'tnum' 1"
  body-lg:
    fontFamily: "Anuphan, Leelawadee UI, Tahoma, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.55
  body:
    fontFamily: "Anuphan, Leelawadee UI, Tahoma, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.55
    fontFeature: "'tnum' 1"
  label:
    fontFamily: "Anuphan, Leelawadee UI, Tahoma, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.45
  caption:
    fontFamily: "Anuphan, Leelawadee UI, Tahoma, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  micro:
    fontFamily: "Anuphan, Leelawadee UI, Tahoma, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.4
rounded:
  sm: "6px"
  md: "8px"
  control: "10px"
  panel: "12px"
  pill-tab: "14px"
  leaf: "16px"
  full: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  3xl: "36px"
components:
  button-primary:
    backgroundColor: "{colors.cover}"
    textColor: "{colors.cover-ink}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.cover-2}"
  button-outline:
    backgroundColor: "{colors.leaf}"
    textColor: "{colors.cover-deep}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-ghost:
    textColor: "{colors.mute}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-ghost-hover:
    backgroundColor: "{colors.wash-deep}"
    textColor: "{colors.ink}"
  button-danger:
    textColor: "{colors.danger}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-danger-hover:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.paper}"
  field:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  chip:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    padding: "4px 12px"
    height: "32px"
  chip-selected:
    backgroundColor: "{colors.cover}"
    textColor: "{colors.cover-ink}"
  leaf:
    backgroundColor: "{colors.leaf}"
    textColor: "{colors.ink}"
    rounded: "{rounded.leaf}"
    padding: "20px"
  stamp:
    backgroundColor: "{colors.sage-soft}"
    textColor: "{colors.cover-deep}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "1px 12px"
  nav-item:
    textColor: "{colors.cover-ink}"
    rounded: "{rounded.pill-tab}"
    padding: "10px 16px"
  nav-item-active:
    backgroundColor: "{colors.leaf}"
    textColor: "{colors.cover-deep}"
  tip-box:
    backgroundColor: "{colors.tip-moss}"
    textColor: "{colors.cover-ink}"
    rounded: "{rounded.pill-tab}"
    padding: "12px 14px"
  wood-sign:
    backgroundColor: "{colors.wood}"
    textColor: "{colors.wood-lettering}"
    typography: "{typography.wordmark}"
    rounded: "{rounded.panel}"
    padding: "14px 16px"
  calendar-today:
    backgroundColor: "{colors.cover}"
    textColor: "{colors.cover-ink}"
    rounded: "{rounded.full}"
    size: "56px"
---

# Design System: yok สมุดงาน

## Overview

**Creative North Star: "The Garden Notebook"**

The app is a work notebook kept in a forest cabin. You open it each morning and come back to a calm green place, not an admin console of grey tiles and blue bars. A forest-green rail holds the wood-plank sign and the page list. The ground is a soft sage-cream, and the work sits on cream leaves with warm seams and soft olive shadows. One honey yellow marks the thing in hand. The home page opens on a hand-drawn landscape (hills, small pines, a lake, a meadow) whose sky follows the clock, with the month calendar on a leaf set into the meadow.

The world borrows a palette and a layout idea from a reference image the user chose: a cosy nature dashboard with a forest sidebar, a landscape header and cream cards. It takes nothing else. No characters, emblems or artwork from the reference appear anywhere. Every drawn element (the landscape, the planks of the sign) is authored for this app.

This is an Operate surface used daily at a desk by one owner. The world shows in material and colour. Layout, labels, tables and forms keep the plain conventions a back-office tool needs. Motion is there only to cover jank: content settles in instead of snapping.

**Key Characteristics:**
- A forest-green rail with cream ink, and the active page as a cream pill.
- A sage-cream page ground with cream leaves (16px corners, 1px warm seam, soft olive shadow).
- Honey yellow only for selection and the thing in hand.
- Looped Thai headings (Noto Sans Thai Looped) over Anuphan for UI and data.
- An authored SVG landscape on the home page, drawn in layers that settle in on load. The sky changes with the hour: dawn, day, dusk, or a moon at night.
- Motion from the transitions.dev token scale, every piece guarded by reduced-motion.

## Colors

Woodland greens and cream paper, warmed with wood and one honey accent. It is a light world throughout.

### Primary
- **Forest Cover** (#3f5d34): the rail, primary buttons, selected chips, the today disc in the calendar. Cream text on it reads at 6.9:1. Its darker steps, **Cover 2** (#36512c) and **Cover 3** (#2c4425), are hover and pressed states and the rail's shaded corner.
- **Deep Moss Ink** (#3a5530): green as text on leaves (headings, icon strokes, outline buttons, the focus ring), 7.6:1 on the leaf.
- **Rail Cream** (#f7f2e1) and **Lichen** (#cdd6b8): text and quiet text on the rail.

### Secondary
- **Sage** (#7f9a62) and **Sage Mist** (#dfe6cc): soft green for bars, stamps (small headings in a pill) and tinted wash areas.
- **Moss Tip** (#557244): the tip box at the rail foot. Cream on it reads at 4.7:1.
- **Plank Wood** (#9a6a3c), **Low Plank** (#8e5d2f) and **Wood Shadow** (#6f4724): the two flat tones and the edge of the wood sign, with **Sign Lettering** (#fdf3dc) at 4.2:1 and 5:1, used only at 19px bold and up.

### Tertiary
- **Honey** (#e9b949), **Honey Wash** (#f8edc6) and **Honey Deep** (#6e5210): text selection, the thing in hand, honey flowers in the landscape. Honey Deep is the only honey used for text.

### Neutral
- **Sage-Cream Ground** (#e6e8d4): the page behind everything, with a faint warm glow at the top. **Ground Seam** (#cdd0b6) draws hairlines on it, and **Ground Mute** (#545440) is secondary text placed directly on it.
- **Leaf** (#fbf8ee): every card. **Paper** (#fffdf6): the brightest surface, used for fields, chips and tables inside leaves.
- **Wash** (#f1ecdb) and **Deep Wash** (#e8e0c9): panels one step darker than the leaf (the month bar, inner groups, ghost-button hover).
- **Seam** (#ddd4ba) and **Soft Seam** (#ebe4cf): leaf borders and row dividers.
- **Bark Ink** (#2d2f22), **Mute** (#5b5946), **Faint** (#6e6b56): body text, secondary text, placeholders.
- **Status:** OK (#3c6b2c on #e2ecd0), Warn (#7a4f00), Danger (#a12a1f on #f8e4dc), Used (#e2ead0) for rows already taken.

### Named Rules
**The One Honey Rule.** Honey marks one thing at a time: the selection, the item in hand. It never fills a heading, a button or a band.

**The Green Means Here Rule.** Forest Cover is where you are and what you can press (the rail, the primary action, today). Any other emphasis uses ink weight, not more green.

## Typography

**Display Font:** Noto Sans Thai Looped (with Anuphan, Leelawadee UI)
**Body Font:** Anuphan (with Leelawadee UI, Tahoma)

**Character:** Looped Thai letterforms give headings the hand-written warmth of a notebook. The loopless Anuphan keeps tables, numbers and forms crisp. Numbers are always tabular.

### Hierarchy
- **Display** (700, 30px on phones, 36px from 640px, 1.25): the home greeting only.
- **Headline** (700, 26px, then 28px from 640px, 1.25): the title of each working page.
- **Wordmark** (700, 26px; 19px in the phone rail): สมุดงาน on the wood sign.
- **Title** (700, 17–19px, 1.4): leaf headings, always with a small green line icon, and the calendar month.
- **Body** (400, 15px, 1.55): everything else. 16px for the home sub-line.
- **Label** (600, 14px): field labels, nav, buttons.
- **Caption** (400, 13px): meta lines, table notes, weekday heads.
- **Micro** (600, 12px): counts and badges only.

### Named Rules
**The Loops Are For Headings Rule.** Noto Sans Thai Looped is for headings, the wordmark and stamps. Data, labels and table cells stay in Anuphan.

## Layout

A two-column shell from 1024px up: a 248px sticky rail and the main column (padding 36px from 1024px, 24px from 640px, 16px below). Under 1024px the rail becomes a top bar. The compact wood sign and the date sit on one row, and the nav scrolls sideways under them. Its right edge fades out (a mask from 72%, with 56px of end padding) so the cut-off tab reads as "more this way".

The home page runs the landscape band full-bleed across the main column (260px tall, 280px from 640px). The greeting sits at the left and a solid date, season and time card at the right. The calendar leaf overlaps the meadow by 40px, keeps to desk width (at most about 920px) and starts on the same left edge as the greeting. It is not centred, so the home page shares one left edge with the working pages. Working pages have no band: they open with their own header row and stack leaves with 20px gaps. Wide tables scroll inside their leaf, never the page.

Spacing runs on a 4px step: 4, 8, 12, 16, 20, 24, 36.

## Elevation & Depth

Depth is soft and ambient. Leaves sit a hair above the ground on one olive shadow, and nothing else floats except toasts and the active nav pill. Inner panels use a darker tone, not a shadow.

### Shadow Vocabulary
- **Leaf** (`box-shadow: 0 1px 2px rgb(58 52 28 / 0.07), 0 10px 24px -16px rgb(52 64 28 / 0.35)`): every card and the home date card.
- **Active pill** (`box-shadow: 0 6px 14px -8px rgb(10 20 5 / 0.7)`): the cream nav pill on the green rail.
- **Wood sign** (`box-shadow: 0 8px 16px -8px rgb(8 16 4 / 0.7)`): the sign hanging on the rail.
- **Today disc** (`box-shadow: 0 4px 10px -4px rgb(30 44 22 / 0.6)`): today's date in the calendar.

### Named Rules
**The Solid Leaf Rule.** Leaves and cards are solid colour. No glass, no backdrop blur, no translucency over the landscape.

## Shapes

Gentle, consistent rounding. Leaves use 16px corners. Nav pills and the tip box use 14px. Panels and the wood sign use 12px. Controls inside leaves use 10px, and buttons and fields use 8px. Chips, stamps, counts and the today disc are full pills or circles. Borders are 1px warm seams; the wood sign alone has a 2px dark-wood edge.

The landscape uses soft, rolling curves and stacked triangle pines. Shapes in the drawing are flat colour, not gradients, apart from the sky, the lake and the meadow fade.

## Components

### Buttons
Calm and solid. They press down 1px on click.
- **Shape:** softly rounded (8px), at least 40px tall.
- **Primary:** Forest Cover with Rail Cream text, a fine inner top light and a 1px bottom line. Hover goes to Cover 2.
- **Outline:** a Leaf background with a Deep Moss Ink border at 40% and green text. Hover fills a 10% green tint and makes the border solid.
- **Ghost:** Mute text. Hover gives a Deep Wash background and Ink text.
- **Danger:** a red outline that fills solid red with white text on hover or focus.
- **Focus:** a 2px Deep Moss Ink outline, offset 2px (honey on the rail).

### Chips
- **Style:** Paper background, Seam border, full pill, 32px tall.
- **State:** the hover border goes green; pressed (`aria-pressed`) fills with Forest Cover and cream text.

### Cards / Containers
- **Corner Style:** 16px.
- **Background:** Leaf, with inner panels in Wash.
- **Shadow Strategy:** the Leaf shadow (see Elevation).
- **Border:** 1px Seam.
- **Internal Padding:** 20px (16px on phones, 24–28px for the calendar on wide screens).

### Inputs / Fields
- **Style:** Paper background, 1px Seam, 8px corners. Hover darkens the border to #c4b997.
- **Focus:** the border goes Deep Moss Ink with a 3px green glow at 20%.

### Navigation
The rail lists หน้าแรก first, then the four working pages, each with a 20px line icon. Items are 600 weight on a 14px-rounded pill. At rest the text is cream with a lichen icon, and hover adds a faint cream wash. The active item is a solid cream pill with green text and its own shadow. Counts sit at the right as small pills and change with a quiet digit cross-fade. On phones the labels shorten (การ์ด, สต๊อก, ยอดขาย, ติดตาม) and the row scrolls with a fading right edge.

### Segmented Control
A Paper bar with a Seam border and 10px corners. A cream pill slides under the active option (250ms, smooth-out). It is measured from the real button, so it never jumps on first paint.

### Wood Sign (signature)
The logo is an authored inline SVG: a wide board of Plank Wood with a narrow Low Plank board below it. A 1.5px seam sits at 84% height, below the lettering and never through it. It also has a small knot in the lower board and two flat nail dots. It has a 2px Wood Shadow edge and 12px corners, with สมุดงาน in Sign Lettering at 26px bold. The compact phone version is a single flat plank with 19px lettering and no seam, knot or nails. Under it sit the date and the version number.

### Landscape Band (signature)
An authored 1200×260 SVG, decorative and hidden from screen readers, made of five layers: far ridges, mid hills with small pines, the lake, the meadow with left pines and flowers, and the big pines on the right. Each layer settles in 90ms after the one before. The sky follows the hour: dawn (5–8) peach with a low sun, day (8–17) pale green with a high sun, dusk (17–20) apricot with a sinking sun, and night with a crescent moon and a few stars. The sky stays light enough that the greeting keeps its contrast. The meadow fades into the page ground at the bottom.

### Calendar
A single leaf. It has a "ปฏิทิน" title with an icon, and a Wash month bar with ghost arrows and the Thai month and B.E. year, which swaps with a short blurred text change. The week starts on อา, with Sunday in Danger red. Day cells are 40px on phones, 48px from 640px and 56px from 1024px. Today is a Forest Cover disc with `aria-current="date"`. Changing month slides the weeks in from the direction of travel. "กลับไปเดือนนี้" appears only while another month is in view.

### Motion
Motion uses the transitions.dev token scale (quick 150ms, fast 250ms, slow 400ms; ease-smooth-out `cubic-bezier(0.22, 1, 0.36, 1)`):
- Each page settles in on a route change: an 8px slide and fade with a 3px blur.
- Loading lists pulse as skeleton leaves, then cross-fade to the content.
- Panels rise 16px when they open, and toasts rise 16px.
- Counts cross-fade digit by digit.
- The slip reader uses the transitions-ui-generation `scan` band while it reads an image.

Every animation has a `prefers-reduced-motion` fallback.

## Do's and Don'ts

### Do:
- **Do** put every block of content on a Leaf (#fbf8ee) with the 16px corner, 1px Seam and Leaf shadow.
- **Do** give every leaf heading a small green line icon in Noto Sans Thai Looped, 17–19px bold.
- **Do** keep numbers tabular, and dates in Thai with B.E. years.
- **Do** take durations and easing from the motion tokens, and ship a reduced-motion fallback with each.
- **Do** keep drawn art (the landscape, the sign) as authored flat-colour SVG made for this app.

### Don't:
- **Don't** use characters, emblems or artwork from the reference image. Only its palette and layout idea belong here.
- **Don't** fake materials with CSS: no wood-grain gradients, bevels or embossing. Draw the material as SVG or leave it flat.
- **Don't** put glass or backdrop blur on leaves or cards over the landscape.
- **Don't** use Honey for headings, buttons or large fills.
- **Don't** bring back the earlier passbook blue (#005a9c) or its grey-blue ground.
