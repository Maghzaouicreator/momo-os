---
name: Momo OS
description: A calm, premium daily system for one life, on the Oura design language.
colors:
  sandstone: "#f7f1e8"
  bone-ivory: "#fefaef"
  sand-deep: "#efe6db"
  hairline: "#ececec"
  ink: "#1c1b1a"
  ink-warm: "#4a4741"
  stone-quiet: "#6e6c68"
  stone-on-sand: "#5f5d59"
  graphite: "#222428"
  oura-indigo: "#4a4af4"
  indigo-ink: "#3b3bd9"
  indigo-mist: "#e7e7fd"
  ember-glow: "rgb(255 182 72 / 0.5)"
  spiral-ochre: "#c4742a"
  dusk-slate: "#2f3a47"
  dusk-graphite: "#1e2427"
  night-ink: "#0c0c14"
  dusk-sheet: "#262c33"
  dusk-quiet: "#b9b6b0"
  dusk-indigo: "#a8a9fc"
  dusk-indigo-ink: "#d6d7ff"
typography:
  display:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "64px"
    fontWeight: 200
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "30px"
    fontWeight: 300
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  serif-accent:
    fontFamily: "Cormorant Garamond, Georgia, serif"
    fontSize: "1.15em"
    fontWeight: 400
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "17px"
    fontWeight: 500
    lineHeight: 1.3
  body:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    letterSpacing: "0.06em"
rounded:
  card: "8px"
  input: "12px"
  hero: "24px"
  pill: "9999px"
spacing:
  hairline: "1px"
  xs: "8px"
  sm: "12px"
  gutter: "16px"
  md: "20px"
  lg: "28px"
components:
  button-primary:
    backgroundColor: "{colors.graphite}"
    textColor: "{colors.sandstone}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.bone-ivory}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  chip:
    backgroundColor: "{colors.bone-ivory}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "40px"
  card:
    backgroundColor: "{colors.bone-ivory}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "16px 18px"
  hero-card:
    backgroundColor: "{colors.sand-deep}"
    textColor: "{colors.ink}"
    rounded: "{rounded.hero}"
    padding: "22px"
  input:
    backgroundColor: "{colors.bone-ivory}"
    textColor: "{colors.ink}"
    rounded: "{rounded.input}"
    padding: "10px 14px"
    height: "44px"
  badge:
    backgroundColor: "{colors.indigo-mist}"
    textColor: "{colors.indigo-ink}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
---

# Design System: Momo OS

## Overview

**Creative North Star: "Sandstone at Dusk"** *(working name, open to change)*

Momo OS is light, ethereal, elegant and premium, on the Oura design language. By day it rests on warm sandstone with ivory surfaces and hairlines; from two hours before the evening check-in until 4 am the whole app turns to dusk, a slate sky fading to near-black, the way the day actually ends. Color lives only in small, local moments: one warm glow behind the time to leave, indigo for progress and the present moment. The interface is never busy, never loud, never clinical.

Components are quiet and precise. Text is set light, in Inter, with one italic serif phrase per heading ("Good morning, *Maya.*"). Depth comes from stepping between surfaces and from 1px hairlines, never from shadows. Pills carry actions; rows carry lists; the screen leads with one thing.

**Key Characteristics:**
- Sandstone day, dusk evening, switched by the rhythm of their day, not by system theme.
- One emphasised element per screen; everything else is a quiet list.
- Light type weights (200 to 300 for display), a single serif accent per heading.
- Hairlines and surface steps instead of shadows.
- Color in localized bursts only: the ember glow, Oura indigo.

## Colors

A warm, desaturated neutral world with two rare accents: a warm ember by day and Oura indigo for the present moment.

### Primary
- **Graphite** (#222428): every primary action (pill buttons, the floating +, done checks by day). In the dusk theme the primary inverts to Sandstone with Dusk Graphite text.

### Secondary
- **Oura Indigo** (#4a4af4): the present and progress only: progress bars, the calendar's now line, focus rings, the skill target mark, badges (as Indigo Ink on Indigo Mist). At dusk it softens to Dusk Indigo (#a8a9fc), and done checks take it.

### Tertiary
- **Ember Glow** (rgb 255 182 72 at 50%): a single radial glow at the bottom of the leave-by card and under the sign-in form. Never a fill, never on text.
- **Spiral Ochre** (#c4742a): the logo's triple spiral only.

### Neutral
- **Sandstone** (#f7f1e8): the day canvas.
- **Bone Ivory** (#fefaef): cards, lists, sheets and inputs by day.
- **Sand Deep** (#efe6db): hero cards (the brief, leave-by) and selected tracks.
- **Hairline** (#ececec): every 1px border and divider.
- **Ink** (#1c1b1a), **Ink Warm** (#4a4741): primary and secondary text.
- **Stone Quiet** (#6e6c68): meta lines, labels and inactive tabs on Sandstone and Bone Ivory; on Sand Deep use **Stone on Sand** (#5f5d59) so it holds 4.5:1.
- **Dusk Slate** (#2f3a47) → **Dusk Graphite** (#1e2427) → **Night Ink** (#0c0c14): the evening gradient, top to bottom. Surfaces at dusk are Sandstone at 7% and 12% opacity; sheets are opaque **Dusk Sheet** (#262c33); quiet text is **Dusk Quiet** (#b9b6b0).

Life areas each keep one muted hue (Health #6f8a5a, Family #b8822e, Marriage #b36a78, Friends #5f86ad, Career #6466d8, Learning #4f8f8c, Money #8a7a3c, Faith #8f73a8), shown as tinted fills and small dots, never as bars.

### Named Rules
**The One Glow Rule.** A screen carries at most one warm glow, and it marks the single thing that matters most right now (the time to leave).

**The Indigo Is Now Rule.** Indigo means "now or progress": the now line, progress, focus, the target mark. It is never a button fill, and never shares a surface with the ember glow.

**The No Red Rule.** No red anywhere; neglect is shown by position, never by color.

## Typography

**Display Font:** Inter (with -apple-system, Segoe UI, Roboto)
**Body Font:** Inter
**Serif Accent:** Cormorant Garamond italic (with Georgia)

**Character:** a light, airy grotesque (standing in for Oura's AkkuratLL) that lets numbers and sentences breathe, with one italic serif phrase to give each heading a human, premium voice.

### Hierarchy
- **Display** (200, 64px, line-height 1, tabular numerals): the time to leave; the one big number on a screen. Its am/pm sits small beside it (300, 22px).
- **Headline** (300, 30px, line-height 1.1; 36px on desktop): greetings and moments ("How was *today?*"). Page titles are 26px at 300 (32px on desktop).
- **Title** (500, 17px): card titles. List rows use 16px at 450; sheet titles 22px at 400.
- **Body** (400, 16px, line-height 1.45): sentences, briefs, notes; meta lines 13 to 14px in Stone Quiet.
- **Label** (500, 12px, letter-spacing 0.06em, uppercase): section labels only ("TODAY", "NETWORK").

### Named Rules
**The One Serif Rule.** Exactly one italic serif phrase per heading, never in body copy, buttons or labels.

**The No Eyebrow Rule.** No small label above a heading; the heading carries itself. Uppercase labels head sections, never cards.

## Layout

Phone-first and one-handed: a single column, 16px gutters, max width 560px, with the bottom tab bar and the floating + in thumb reach. Content keeps 160px of bottom padding so the last row clears the tab bar and the +. The + steps aside while scrolling down and returns on the way up.

From 1024px the app becomes a desktop layout: a 232px sidebar, content up to 1360px, Today as two columns (the day's list beside a 340px schedule rail), Commitments as list and detail side by side, and sheets sliding in from the right (440px) instead of rising from the bottom. Calendar opens on Agenda on phones and on Week on desktop.

Rhythm: sections are separated by 28px above their label and 10px below; rows are 48px minimum with 12px vertical padding; cards pad 16 to 18px, hero cards 22px.

## Elevation & Depth

Flat by design. Depth comes from three surface steps (Sandstone, Bone Ivory, Sand Deep by day; translucent sandstone layers over the dusk gradient by night) and 1px hairlines. The only shadows are functional: the floating + (`0 6px 20px rgb(28 27 26 / 0.14)`) and a dragged calendar event.

### Named Rules
**The No-Shadow Card Rule.** Cards, rows, sheets and panels never cast shadows; a surface step or a hairline separates them.

## Shapes

Gently curved, never sharp: 8px for cards and lists, 12px for inputs, 24px for hero cards and sheets, and full pills for every button, chip, segmented control, tag and toast. Circles mark done (the check circle) and people (avatars). No thick borders: hairlines only, dashed for planned commitment blocks.

## Components

### Buttons
Quiet and precise.
- **Shape:** full pill (9999px), 44px tall, 20px side padding, weight 500, letter-spacing 0.02em.
- **Primary:** Graphite with Sandstone text by day; Sandstone with Dusk Graphite text at dusk.
- **Secondary:** Bone Ivory with a hairline. **Text:** no fill, Stone Quiet.
- **Focus:** a 2px Oura Indigo ring, offset 2px, on keyboard focus only.

### Chips
- **Style:** Bone Ivory pills with a hairline, 40px tall.
- **State:** selected chips fill Graphite; life-area chips carry a dot in their area color and fill with it when selected.

### Cards / Containers
- **Corner Style:** 8px; hero cards 24px.
- **Background:** Bone Ivory; hero cards Sand Deep.
- **Shadow Strategy:** none (see Elevation & Depth).
- **Border:** 1px hairline; hero cards none.
- **Internal Padding:** 16 to 18px; hero 22px.

### Inputs / Fields
- **Style:** Bone Ivory, 1px hairline, 12px radius, 44px tall; caret in Oura Indigo.
- **Focus:** the 2px Oura Indigo ring.

### Navigation
Five labelled tabs (Today, Calendar, Commitments, Growth, People) in a translucent bar with a hairline above; the active tab is Ink with a 2px line along its top edge, the rest Stone Quiet. Desktop uses a sidebar of pill links.

### Today Row (signature)
One quiet row per thing to do: a 22px check circle (44px target) on the left, the title (16px) with one line of context, and a small meta on the right (rhythm dots or "Daily"). Tap the circle for Done, swipe right for Done and left for Snooze, tap the row for a sheet with Done, Snooze, Skip and details. Rows sit in one Bone Ivory list with hairlines between them.

### Leave-by Card (signature)
A Sand Deep hero card: the leave time in Display weight 200 with a small am/pm, "Leave for {event} at {time}", travel and arrival time, an "Alarm set" pill tag, and the day's one Ember Glow rising from the bottom.

## Do's and Don'ts

### Do:
- **Do** lead each screen with one element (the brief, the leave time) and set everything else as a quiet list.
- **Do** keep secondary text at 4.5:1 or better: Stone Quiet on Sandstone and Bone Ivory, Stone on Sand on Sand Deep.
- **Do** use pills for every action and hairlines for every separation.
- **Do** switch to the dusk theme from two hours before the check-in until 4 am.
- **Do** show private items with the neutral label, and hide their places.

### Don't:
- **Don't** put a small label above a heading.
- **Don't** use colored side bars or borders thicker than 1px on cards, rows or events.
- **Don't** add shadows to cards, rows or sheets.
- **Don't** use red, overdue counters or broken streaks.
- **Don't** put the ember glow and indigo on the same surface, or use indigo as a button fill.
- **Don't** set body, buttons or labels in the serif.
- **Don't** use text characters (› ✓) as icons; icons are drawn SVG at a 1.6 stroke.
