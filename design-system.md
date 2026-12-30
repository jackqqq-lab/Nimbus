# Nimbus Design System

> Version 1.1 · 20 Dec 2026 · Status: in use during development. Follow the [Change log](#16-change-log) at the end of this document.
> Visual source: [the Nimbus design canvas](https://claude.ai/artifact/HxieTy3WK12rZ2TvftQGhd) (visual direction board, Photos screens, Drive, phone viewer, import, logo)

This document is the source of truth for how Nimbus looks. It is written for two readers: the **AI/developer** who writes the code (firm rules, ready-to-use tokens) and the **human** who wants to understand the design direction (a short explanation in each section).

**How to read it as an AI:**
- The words **MUST** and **DO NOT** are hard rules. **Should** is a default that may be broken with a clear reason.
- Always use tokens (CSS variables or Tailwind classes built from tokens). DO NOT write hex values, px values, or durations directly in components.
- If something isn't covered here, follow the closest component's pattern, then note it in [Open decisions](#15-open-decisions).

---

## Table of contents

1. [Principles](#1-principles)
2. [UI stack](#2-ui-stack)
3. [Color tokens](#3-color-tokens)
4. [Typography](#4-typography)
5. [Space, corners, shadows](#5-space-corners-shadows)
6. [Solid panels](#6-solid-panels)
7. [Icons](#7-icons)
8. [Motion](#8-motion)
9. [Layout & responsive](#9-layout--responsive)
10. [Components](#10-components)
11. [UX patterns](#11-ux-patterns)
12. [Language & text (i18n)](#12-language--text-i18n)
13. [Accessibility](#13-accessibility)
14. [Logo](#14-logo)
15. [Open decisions](#15-open-decisions)
16. [Change log](#16-change-log)

---

## 1. Principles

| # | Principle | What it means in code |
|---|---|---|
| 1 | **Content in front** | The UI chrome is neutral and thin, in the spirit of iCloud Photos and Google Photos: a bluish-white background and a tight photo grid (3 px gap) without frames. Strong color is used for actions, and its meaning stays the same on every screen. |
| 2 | **Familiar, not a copy** | Patterns known from iCloud Photos and Google Photos (Library, Album, Live Photo, a sidebar with a pill-shaped active item, large month headers) with Nimbus's own logo, icons, fonts, and name. DO NOT use Apple or Google logos, icons, fonts, or product names. |
| 3 | **Feels fast** | Thumbnail first, full resolution follows. A large grid MUST be virtualized. Skeletons, not spinners, for content areas. |
| 4 | **One home, two spaces** | Photos and Drive share the same sidebar, search, toolbar, and tokens. |
| 5 | **Privacy is visible** | Anything open to the public (share links through Funnel) MUST be marked with the `--share` color and a share icon. |
| 6 | **Phone first, laptop too** | Touch targets of at least 44 × 44 px. Every screen MUST work at a width of 360 px. |

---

## 2. UI stack

Chosen because it fits the visual direction (CSS tokens, solid panels, accessible components) and runs directly on Windows 10 without Docker.

| Need | Choice | Notes |
|---|---|---|
| Framework | **Next.js 16** (App Router) + React + TypeScript | The latest stable version at the moment is 16.x ([nextjs.org/blog](https://nextjs.org/blog)). |
| Styling | **Tailwind CSS v4** | CSS-first configuration through `@theme`, which suits the tokens below ([Tailwind v4](https://tailwindcss.com/blog/tailwindcss-v4)). |
| Base components | **shadcn/ui** (on top of Radix) | Already supports Tailwind v4 ([shadcn/ui Tailwind v4](https://ui.shadcn.com/docs/tailwind-v4)). Components are copied into the repo, so they are free to restyle to Nimbus's look. |
| Icons | **lucide-react** | A 2 px line style, matching section 7. |
| Font | `next/font/google` → Plus Jakarta Sans, JetBrains Mono | Self-hosted at build time, so it still works offline on localhost. |
| Light/dark theme | **next-themes** | A `data-theme` attribute on `<html>`. |
| i18n | **next-intl** | The default and only language is `en`. |
| Virtual grid | **@tanstack/react-virtual** | For a library of tens of thousands of photos. |
| Animation | CSS transitions for almost everything. **Motion** only for the thumbnail → viewer transition. | See section 8. |

The suggested folder structure:

```
src/
├─ app/                 # Next.js routes
├─ components/
│  ├─ ui/               # restyled shadcn components
│  └─ nimbus/           # special components: PhotoTile, LiveBadge, ...
├─ styles/
│  └─ tokens.css        # ALL the tokens in this document
└─ messages/
   └─ en.json
```

---

## 3. Color tokens

Colors and fonts may be customized at the end of development. For that reason every value MUST go through a token in one `tokens.css` file, so changing the theme happens in one place.

### 3.1 Semantic tokens

The palette follows Google Photos's color layout (a bluish-white background, neutral gray, a blue accent, an active item as a light-blue pill) and iCloud Photos (blue as the action color). Dark mode uses a neutral charcoal gray, not midnight blue.

| Token | Light | Dark | Used for |
|---|---|---|---|
| `--bg` | `#F8FAFD` | `#131314` | the page background |
| `--surface` | `#FFFFFF` | `#1E1F20` | cards, tables, solid panels |
| `--surface-muted` | `#F1F3F4` | `#28292A` | the segmented control background, skeletons |
| `--border` | `#DADCE0` | `#444746` | edge lines, dividers |
| `--text` | `#1F1F1F` | `#E3E3E3` | main text |
| `--text-muted` | `#5F6368` | `#C4C7C5` | secondary text, labels |
| `--accent` | `#1A73E8` | `#1A73E8` | the main button, active item, focus ring |
| `--accent-fg` | `#FFFFFF` | `#FFFFFF` | text on `--accent` and on solid functional colors |
| `--accent-soft` | `#E8EAED` | `#37393C` | the background of an active or selected item (sidebar pill, segmented, chip). Neutral gray, not blue: a bit darker than the panel in the light theme, a bit lighter in the dark theme. |
| `--accent-text` | `#0842A0` | `#A8C7FA` | accent text on a soft background |

In dark mode the button fill color is deliberately the same as in light mode (deeper, with white text). DO NOT use a light pastel color as a fill in dark mode.

### 3.2 Functional colors and space colors

Every color has three variants: full (fills, dots, icons), soft (backgrounds), and text (on a soft background). Space colors (Favorites, Album, Drive) are only used for small markers such as the favorite heart and the storage meter segments. `--accent` does not change per space: it is always blue.

| Function / space | Token | Full | Soft (light) | Text (light) |
|---|---|---|---|---|
| Library | `--photos` | `#1A73E8` | `#E8EAED` (dark `#37393C`) | `#0842A0` |
| Favorites | `--fav` | `#D6204F` | `#FDE0E8` | `#A1103A` |
| Album | `--album` | `#B06000` | `#FEEFC3` | `#7A4100` |
| Drive | `--drive` | `#0F766E` | `#CCFBF1` | `#115E59` |
| Publicly shared | `--share` | `#7C3AED` (dark `#8046EE`) | `#EDE9FE` | `#5B21B6` |
| Success / accept / import | `--success` | `#188038` | `#CEEAD6` | `#0D652D` |
| Delete / error | `--danger` | `#D93025` | `#FAD2CF` | `#A50E0E` |
| Live Photo | `--live` | `#4DA3FF` | `#FEF3C7` | `#92400E` |

The contrast of white text on the light full colors: Library 4.5, Favorites 5.0, Album 4.7, Drive 5.5, Share 5.7, Success 5.0, Delete 4.8. DO NOT use a full color as text on white. Use the "Text" variant.

### 3.3 Button and icon colors

All buttons and navigation icons are **blue** (`--accent`). Only two other colors may be a button fill, because their meaning stays fixed:

| Action | Color |
|---|---|
| All regular actions (Upload, Search, New album, Share, Copy link, Create link) | `--accent` blue |
| Accept, Start import | `--success` green |
| Delete, Revoke, Empty, delete confirmation | `--danger` red |

Small exceptions mark a state, not an action: an active Favorites heart is `--fav`, and the "shared" icon in the Drive table is `--share`.

### 3.4 `tokens.css`

The source of truth for the values is `apps/web/src/styles/tokens.css`. In short:

```css
@theme inline {
  --color-accent: var(--accent);          /* + -fg, -soft, -text */
  --color-fav: var(--fav);                /* + -soft, -text; the same for album, drive, share, success, danger */
  --radius-thumb: 4px;  --radius-sm: 10px;  --radius-md: 14px;
  --radius-lg: 20px;    --radius-xl: 26px;  --radius-pill: 999px;
}
:root {
  --bg: #f8fafd;  --surface: #ffffff;  --surface-muted: #f1f3f4;
  --border: #dadce0;  --text: #1f1f1f;  --text-muted: #5f6368;
  --photos: #1a73e8;  --accent: var(--photos);  --accent-fg: #ffffff;
}
[data-theme="dark"] {
  --bg: #131314;  --surface: #1e1f20;  --surface-muted: #28292a;
  --border: #444746;  --text: #e3e3e3;  --text-muted: #c4c7c5;
  --accent-fg: #ffffff;
}
```

---

## 4. Typography

One type family: **Plus Jakarta Sans** (free, made by an Indonesian designer). **JetBrains Mono** only for paths, checksums, and code.

| Role | Size / line height | Weight | Letter spacing | Example |
|---|---|---|---|---|
| Display | 40 / 44 | 800 | −0.03em | "December 2026" in the month header |
| Title | 28 / 34 | 700 | −0.02em | an album title, a page title |
| Toolbar title | 22 / 28 | 800 | −0.02em | the title in the toolbar |
| Subtitle | 18 / 26 | 600 | 0 | "Saturday, 19 Dec · Ubud" |
| Body | 15 / 22 | 400 | 0 | general text |
| Small body | 14 / 20 | 500 | 0 | sidebar items, table cells |
| Caption | 12 / 16 | 600 | 0 | file name, size, meta |
| Label | 11 / 14 | 700 | 0.08em, UPPERCASE | sidebar group titles |

Rules:
- `font-variant-numeric: tabular-nums` is REQUIRED for file sizes, counts, dates, and video durations.
- Number and date formats MUST go through `Intl` for the locale (`24,318` for en). DO NOT format them by hand.
- Text is at least 12 px. DO NOT go smaller, badges included.

---

## 5. Space, corners, shadows

**Spacing:** multiples of 4 px. The scale in use: 4, 8, 12, 16, 20, 24, 32, 48, 64. In Tailwind v4 this matches the default scale (`p-1` = 4 px).

**Corners:** the bigger the element, the rounder it is, like a cloud.

| Element | Token |
|---|---|
| Photo thumbnail | `--radius-thumb` (4 px) |
| Small chip, menu item | `--radius-sm` (10 px) |
| Input, dropdown menu | `--radius-md` (14 px) |
| Card, table | `--radius-lg` (20 px) |
| Panel (sidebar, toolbar, sheet) | `--radius-xl` (26 px) |
| All buttons, sidebar items, segmented control, badges | `--radius-pill` |

**Shadows:** only for floating layers (menus, modals, viewer, panels). A card on `--bg` only needs a `--border` edge line, without a shadow.

---

## 6. Solid panels

Nimbus **does not use glass effects**. The sidebar, toolbar, selection bar, toast, and upload panel are solid panels that float 12 px from the edge, with a thin border and a soft shadow. The owner chose this look because it is calmer and easier to read over photos.

### 6.1 Variants

| Variant | Background | Used in |
|---|---|---|
| `panel` | `--surface`, a `--border` line, a `--float` shadow | the sidebar, toolbar, bottom bar, selection bar, toast, upload panel |
| `panel-dark` | `#18181A`, a white line at 14%, white text | the controls in the photo viewer and the Drive preview (always dark, whatever the theme) |

### 6.2 Implementation

```css
@utility panel {
  background: var(--surface);
  border: 1px solid var(--border);
  box-shadow: var(--float);
}
@utility panel-dark {
  background: #18181a;
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: var(--float);
  color: white;
}
```

### 6.3 Rules

- MUST: a panel is only for **navigation and controls**. DO NOT use it for content (photo cards, table contents, long text).
- DO NOT use `backdrop-filter`, transparency, or edge shine on a panel. There is no glass effect setting.
- Panels may stack at most 2 layers. Elements inside a panel use `--surface-muted` to set themselves apart.

---

## 7. Icons

- Library: **lucide-react**, 2 px strokes, rounded ends, a 24 px grid.
- Sizes: 16 (inside a badge), 18 (in a button), 20 (sidebar), 24 (bottom bar and viewer).
- The icon color follows `currentColor`. The icon on an active item follows `--accent-text`.
- DO NOT use emoji as icons. DO NOT use other brands' icons or logos.
- An icon without a label MUST have an `aria-label` on its button. A decorative icon MUST be `aria-hidden="true"`.

The core icon mapping:

| Concept | Lucide icon |
|---|---|
| Library | `Image` |
| Favorites | `Heart` |
| Live Photo | the custom `LiveIcon`: 2 circles + 1 dashed circle, color `--live` |
| Video | `Video` |
| Album | `Layers` |
| Drive file / folder | `Folder`, `File` |
| Recent | `Clock` |
| Import | `Download` |
| Upload | `Upload` |
| Shared | `Share` (color `--share`) |
| Trash | `Trash2` |
| Search | `Search` |

---

## 8. Motion

| Interaction | Duration | Easing |
|---|---|---|
| Hover, focus, color change | `--duration-fast` (160 ms) | `--ease-out` |
| Opening a menu, a toast appearing | 200 ms | `--ease-out` |
| Opening the viewer (the thumbnail grows to full screen) | `--duration-base` (240 ms) | `--ease-out`, using Motion `layoutId` |
| A Live Photo starting to play on hover | a 400 ms delay, then the video fades in over 160 ms | linear |

- MUST: respect `prefers-reduced-motion`. When it is on, every position and scale transition is turned off (straight to the end state), and a Live Photo doesn't autoplay on hover.
- DO NOT use animations that keep running by themselves (an automatic carousel, a shimmer outside a skeleton).

---

## 9. Layout & responsive

| Width | Navigation | Photo grid |
|---|---|---|
| ≥ 1280 px | A 236 px sidebar panel, floating 12 px from the edge | 6–8 columns |
| 1024–1279 px | A 236 px sidebar panel | 5 columns |
| 768–1023 px | A 72 px icon sidebar | 4 columns |
| < 768 px | A **bottom bar panel** with 4 tabs: Library, Album, Drive, More | 3 columns |

- The top toolbar: a 68 px high panel, floating 12 px from the edge. The grid content scrolls under the toolbar.
- The photo grid: a 3 px gap, square thumbnails, grouped by day with a date + location header.
- A date scrubber on the right side of the grid (desktop) to jump to a month or year.
- The Drive detail panel: a 320 px panel on the right. On a phone it becomes a bottom sheet.
- Pages MUST NOT scroll horizontally at 360 px. A wide table is wrapped in `overflow-x: auto`.

---

## 10. Components

Base components are taken from shadcn/ui and restyled with the tokens above. Components specific to Nimbus live under the `components/nimbus/` folder.

### 10.1 Buttons

All buttons are **pills** (`--radius-pill`), like iCloud Photos and Google Photos.

| Variant | Look | When |
|---|---|---|
| `primary` | a blue `--accent` fill, `--accent-fg` text, a thin shine | the main action (Upload, Continue, Search, New album, Create link) |
| `success` | a green `--success` fill | Accept, Start import |
| `danger` | a red `--danger` fill | delete confirmation, Revoke |
| `danger-soft` | a `--danger-soft` background, `--danger-text` text | Delete or Empty in the toolbar |
| `secondary` | a `--surface` background, a `--border` line | the second action |
| `soft` | an `--accent-soft` background, `--accent-text` text | a light action (Share, Copy link) |
| `ghost` | no background, `--surface-muted` on hover | actions in the toolbar, selection bar, and viewer |

- MUST: blue for all regular actions. DO NOT add a new button fill color without noting it here.
- Height 44 px (default) or 40 px (desktop toolbar).
- An 18 px icon to the left of the label, an 8 px gap.

### 10.2 Components specific to Nimbus

| Component | Contents and behavior |
|---|---|
| `Panel` | the `panel` or `panel-dark` utility (section 6). |
| `Sidebar` | the logo + PHOTOS / DRIVE / MORE groups, 40 px items. An active item: an `--accent` background at 14%, `--accent-text` text. The import progress shows as a percentage on the Import item. A disk meter at the bottom. |
| `Toolbar` | the title + meta, the Upload button. The type and time scale are in the control row below it. |
| `KindFilter` | the `Segmented` type control inside `ViewControls`. The choice is kept in `localStorage` and applies in every photo view. It stays visible even if the result is empty, so you can go back to All. |
| `FilterChips` | an `--accent-soft` pill for the date (from Memories) or area (from Map) currently filtering the Library, with an X button. 36 px high (44 px on touch screens). |
| `DriveSearch` | a pill input above the Drive table, filtering file names in the open folder (without changing page). It is emptied again when moving folders. |
| `SettingsPage` | the Appearance (theme), Live Photo (autoplay), and Account (Sign out, a `danger` button) sections. Every choice uses `Segmented`. |
| `StorageSettings` | the "Storage location" section in Settings. **One location** for all data (original photos and videos, thumbnails, Drive, backups): one row with the path, usage, the drive's free space, and one Move button that opens a dialog for entering the destination path. When done, a gray row "Old data is still at …" with a Delete old data button and a confirmation dialog. The move progress shows as a card in `ProcessPopup`. |
| `PhotoTile` | a thumbnail the size of its original ratio (row-justified like Google Photos, `--radius-thumb`, a 3 px gap). A click opens the viewer. Ctrl/Cmd+click adds or removes one selection, Shift+click selects a range, and while anything is selected a plain click also selects. Selected: a 3 px accent ring. Overlay: `LiveBadge` top left, the video duration bottom right. With the pointer over it: "…" top right and a heart bottom left (a 16 px icon in a 24 px circle). On touch screens a tap opens. Right-click opens `AssetMenu`, or the menu for the whole selection in select mode. |
| `LiveBadge` | a dark translucent pill `rgba(15,23,42,.62)`, the Live icon in `--live`, bold 12 px "LIVE" text. Clickable to turn autoplay off. |
| `SelectionBar` | a panel pill at the bottom center: "N selected" + Add to album, Share, Download, Delete. |
| `ViewControls` | in the header, before Upload. The time scale (Day, Month, Year, All) as `Segmented`, shown at ≥ 768 px. The type filter (All, Photos, Live, Video) through one blue tuning-icon button that opens a `panel` menu with a checkmark list, with a blue dot on the icon when the type isn't All. Below 768 px that menu also holds the time scale. |
| `MonthPicker` | a calendar button (a blue icon) in the header, leftmost among the Library controls, following iCloud Photos web. It opens a two-column `panel` window: a **list of years** on the left (the active year on an `--accent-soft` background) and on the right the year's title with a **3-column month grid** holding cover photos (the month's first photo) and the month name in a dark ribbon at the bottom. Only months that have photos are shown and loaded, in order from January. Choosing a month closes the window and scrolls the grid there. Covers load only when the window is open. |
| `DateScrubber` | an iOS-style floating capsule on the right edge, only at ≥ 768 px. A 36 px capsule (edge, `shadow-float`) holding a bold year and month dots; it appears while scrolling or when the pointer is on the ruler, fading 300 ms after 2.5 seconds. The active marker (blue accent, 3 px) is always visible, widening when the capsule appears, with a month capsule beside it. A hover line (text color, 2 px) follows the pointer with its own month capsule. Dragging is smooth without stopping at each month; the up/down arrows jump by month. The browser's default bar is hidden. |
| `PathPicker` | a replacement for the path typing field: a gray box holding the chosen path (or "Nothing chosen yet") and a secondary button with the icon **Choose folder…** / **Choose ZIP file…** that opens the real File Explorer window on the Nimbus computer (Windows). Used in the folder/ZIP import and the move-storage-location dialog. The main action button stays disabled until something is chosen. |
| `ProcessPopup` | a stack of panel cards in the **bottom-right corner** (max width 20 rem) for every running process: uploads (with progress and a close button once finished), file processing (with a soft-red Stop button that force-stops and marks the files failed), face recognition (progress), and iCloud import (a View button). Invisible when no process is running. On a phone it sits above toasts. |
| `PhotoViewer` | a modal colored to follow the theme (`bg-surface`, blue accent icons), imitating iCloud web: on the left a top bar holding back (<), full screen, the zoom slider (− ○── +) and the zoom mode button; in the center the location (bold) and a small line with the date, time, and "n of total"; on the right info, share, like, download, delete, and "…". The download button directly downloads the most compatible version (JPEG or MP4 H.264); the other options (Live Photo ZIP, original file, compatible) are under "…" > More download options. "…" and a right-click anywhere in the viewer (full screen too) open `AssetMenu`. The arrows are 48 px circles. The old video is stopped and its source released when moving on. The photo in the middle, a row of narrow thumbnails (28 px, the one being viewed 48 px with an accent ring) at the bottom and always centered. The arrows only appear in the 18% of the left/right edge. Double-click doesn't zoom. Outside zoom mode, scrolling moves between photos (a 450 ms pause); in zoom mode, scrolling zooms and holding the left button pans. A Live Photo plays when the pointer is over the photo, not over the LIVE mark. Full screen: the top bar appears when the pointer is at the top. The download menu uses `panel`. |
| `FileTable` | a real `<table>`: Name, Modified, Size, Access. A "Public" badge in `--share`. A selected row has an `--accent` background at 8%. |
| `DropZone` | a dashed `--accent` line at 35%, the text "Drag files or a folder here to upload". |
| `ImportWizard` | a panel sheet, a 3-step stepper (Source, Set up, Process), 3 source cards, a progress card with statistics. |
| `StorageMeter` | a 6 px bar, with Photos (`--accent`) and Drive (`--accent` 60%) segments, and a disk and GB label. |
| `Toast` | a panel, bottom left (desktop) or above the bottom bar (phone). A running process uses `ProcessPopup` at the bottom right, not a toast. For delete there MUST be an **Undo** button for 6 seconds. |

### 10.3 Empty, loading, and error states

- **Loading:** a skeleton with the same shape as its content (gray `--surface-muted` blocks). A spinner only inside a button that is processing.
- **Empty:** a 48 px icon, one sentence of explanation, one action button. Example: "No photos yet. Import from iCloud or upload from your laptop." + an **Import** button.
- **Error:** explain what failed and what can be done. Example: "3 files failed to import. Try again?" + a **Try again** button. DO NOT show a raw error message from the server.

---

## 11. UX patterns

| Moment | Behavior | Reason |
|---|---|---|
| Viewing a Live Photo | Desktop: a 400 ms hover on the thumbnail or viewer, the video plays without sound. Phone: long press. The LIVE badge is clickable to turn it off. | Matches phone habits, without an autoplay that makes the grid busy. |
| Browsing the library | A grid by day, Year / Month / Day / All zoom, a date scrubber. | A library of tens of thousands of photos stays easy to navigate. |
| Selecting many | Click the circle on a thumbnail, Shift+click for a range, drag-select on desktop. `SelectionBar` appears. | Bulk actions without a special mode. |
| iCloud import | A 3-step wizard. It can be closed, the import runs in the background, progress shows in the sidebar, and a notification when done. | Importing thousands of files takes a long time. |
| Sharing | A public link is always the `--share` color, with an expiry date and a revoke button. A shared item gets a small icon in the grid. | Prevents sharing without noticing. |
| Delete | Goes to the Trash for 30 days + an Undo toast. A permanent delete only from the Trash, with a confirmation dialog. | Memories must not be lost to a wrong click. |
| Keyboard shortcuts | `/` search, `U` upload, `F` favorite, `Delete` delete, `←` `→` previous/next photo in the viewer, `Esc` close. | Fast for desktop users. Shortcuts are only active while focus isn't in an input. |

---

## 12. Language & text (i18n)

- The only language is **English** (`en`). The Indonesian messages file was removed on 30 Dec 2026; a new language can be added as another file next to `en.json`.
- MUST: no UI text is written directly in a component. All text goes through `next-intl` with named keys per area, for example `photos.toolbar.upload`, `import.step.source`.
- MUST: counts use ICU plural rules, for example `{count, plural, one {# photo} other {# photos}}`.
- Dates and numbers go through `Intl.DateTimeFormat` / `Intl.NumberFormat` with the active locale. The default time zone is `Asia/Jakarta`.
- The design MUST tolerate text 30% longer (other languages can be longer). DO NOT give a labeled button a fixed width.

**Writing style (en):**
- Casual and clear, addressing the reader as "you". Example: "You can close this screen."
- A button label is a verb: Upload, Import, Share, Delete, Undo.
- Terms kept as they are: Live Photo, Upload, Library, Drive, Album.
- Short sentences, with no technical jargon in the UI (don't write "ContentIdentifier" or "icloudpd" in the main places; they may appear in advanced details).

---

## 13. Accessibility

- Text contrast of at least **4.5:1** (3:1 for text ≥ 24 px and important icons), in every theme and over photos.
- Every control uses a real element: `<button>`, `<a href>`, `<input>` + `<label>`, `<table>`. DO NOT put `onClick` on a `<div>`.
- Keyboard focus MUST be visible: a 2 px `--accent` ring with a 2 px offset.
- A photo thumbnail MUST have alternative text (from the caption, place, or date), for example "Photo, 19 Dec 2026, Ubud".
- Color is not the only marker: the public status also uses a "Public" label, and a Live Photo uses the text "LIVE".
- Touch targets of at least 44 × 44 px.
- Respect `prefers-reduced-motion` and `prefers-reduced-transparency`.

---

## 14. Logo

**The chosen symbol: the lens cloud** (concept C). One solid silhouette made of three circles and a flat base, with a lens hole and a dot in the middle: a photo and a cloud in one mark.

The master SVG (one color, using `currentColor`):

```svg
<svg viewBox="11 -3 100 100" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Nimbus">
  <defs>
    <mask id="nimbus-lens">
      <rect x="0" y="-10" width="130" height="120" fill="#fff"/>
      <circle cx="60" cy="53" r="12" fill="#000"/>
      <circle cx="60" cy="53" r="4.5" fill="#fff"/>
    </mask>
  </defs>
  <g fill="currentColor" mask="url(#nimbus-lens)">
    <circle cx="32" cy="58" r="18"/>
    <circle cx="60" cy="44" r="26"/>
    <circle cx="88" cy="56" r="20"/>
    <rect x="32" y="56" width="56" height="20"/>
  </g>
</svg>
```

A note for developers: the mask `id` MUST be unique if the logo appears more than once on a page (use `useId()` in React).

| Variant | Rule |
|---|---|
| The symbol in the sidebar | always blue `--accent`, in both light and dark themes. The "Nimbus" text uses `--text`: black on a light background, white on a dark one. |
| The app icon (PWA) | A square with corners at 22% of the side, a blue gradient `#7CC0FF → #2F7BF5 → #1D4ED8` (160°), a white symbol at 66% of the width, a glass shine on top. The dark version: a `#25324D → #0B1220` background, a `#93C5FD` symbol. |
| Wordmark | The symbol + "Nimbus" in Plus Jakarta Sans 700, letter spacing −0.045em. The distance from the symbol to the text = the diameter of the lens hole. |
| 16 px favicon | Use the cloud without the lens hole (the hole disappears at this size). From 32 px use the full symbol. |

DO NOT: add an outline or gradient to the one-color symbol, rotate or stretch the symbol, change colors outside the palette, or place the symbol directly over a photo without a glass panel.

The safe space around the logo is at least the height of the lens hole.

---

## 15. Open decisions

| Topic | Current status | When it's decided |
|---|---|---|
| The final accent color and font | Blue `#1A73E8` + Plus Jakarta Sans, can be swapped at the end of development through `tokens.css` | End of development |
| Theme | Follows the system, can be chosen manually in Settings. The glass effect has been removed. | Done |
| Language | English only. The i18n structure is in place, so another language only needs another messages file. | Done |
| File location | Kept as a project file, moved into the repo (`docs/design-system.md`) when development starts | Start of development |

---

## 16. Change log

This document MUST be updated every time the look changes at the owner's request. Add the new row at the top.

| Date | Change | Reason |
|---|---|---|
| 30 Dec 2026 | People page: a soft-blue card with a primary **Scan faces** button (face-scan icon) while the models aren't installed; the button shows a spinner and "Downloading…" while it works, and "Try again" after a failure. In the bottom-right dock: a "Downloading the face models…" card, then the existing progress card, then a green toast "Face scan finished" (only after 20 or more photos). | Face scanning starts from a button and runs in the background; no terminal. |
| 30 Dec 2026 | People page: a soft-blue notice card above the grid when Nimbus isn't sure which named person a new group is. Each row has the face (round, 3 rem), "Is this {name}?" and a green Yes and a plain No button. Hidden when there are no questions. | Changing the face model keeps names; doubtful groups are asked instead of guessed. |
| 30 Dec 2026 | The timeline no longer renders inside the scroll event (`useFlushSync: false` on the window virtualizer). Looks the same; fast scrolling through 11,000 photos went from p95 33 ms per frame to 17 ms. | Performance test: scroll handlers were the longest tasks while scrolling. |
| 30 Dec 2026 | Settings > Backup: a secondary **Check backup** button beside "Back up now" (hint text under the row), and a status line that says how many files were compared and repaired after a check. `ProcessPopup` shows a yellow warning card, "The background worker isn't running…", while the worker's heartbeat is missing. | The worker could die without any sign; a backup check needed a way to start from the app. |
| 30 Dec 2026 | New Settings section "Backup to another drive": the chosen folder with the free space of its drive, an Off/Daily/Weekly segmented control, a "Back up now" button, and a status line (progress while running; green when the last backup is fine, red with the error when it failed). It is optional: with no folder chosen it only shows the explanation. | Owner asked for an optional backup of photos and the database to another disk, with a schedule and the last status. |
| 30 Dec 2026 | The "Delete failed items" confirmation now shows how many files will be deleted, and warns when some came from the watch folder (they were removed there, so Nimbus may hold the only copy) and suggests Retry first. | A failed item isn't visible in the grid, so Trash would hide it; a clear confirmation is safer. |
| 30 Dec 2026 | Cancelling an iCloud import on the Import page now also turns the hourly check off. The toast says so (success style instead of warning), and the hourly checkbox updates right away. | A cancelled import was started again by the next hourly check, so the cancel looked broken. |
| 30 Dec 2026 | The delete confirmations (move to trash, permanent delete, empty trash, delete failed items) now end with "Your photos in iCloud are not deleted." | Nimbus never deletes from the real iCloud account; the owner wants that said where it matters. |
| 30 Dec 2026 | The whole project was switched from Indonesian to English: UI text (`messages/en.json` replaces `id.json`, the locale is `en`), server error messages, the shared-link pages, the CLI, code comments, tests, and docs. The watch folder `inbox/otomatis` is now `inbox/watch` (an existing old folder is moved over once, so files left in it aren't lost), and the docs screenshots have English file names. The time zone stays `Asia/Jakarta`. | Owner's request. |
| 20 Dec 2026 | Skeletons for data that is slow to load: `Skeleton` (a pulsing block), `Loading` (a `role=status` wrapper with text for screen readers), `CardSkeleton`, `RowSkeleton`, `TileCardSkeleton`. Used in Import (the iCloud card, history, storage), Album, People, Share links, Files, Map, and the storage settings. Their shape imitates the real contents so the page doesn't jump. | Owner's request. |
| 20 Dec 2026 | The layout follows the 21st.dev references (confirmation dialog, right-click menu, album card). Dialog: a soft icon circle before the title (red with a warning triangle for danger, blue with a question mark for ordinary confirmation). Menu: keyboard shortcuts on the right of an item, only the ones that really apply (Ctrl+A, Ctrl+D). Album and person cards without a frame: a rounded cover with a light shadow, the name and count below, a soft background when highlighted. Optimization: grid tiles are wrapped in `memo` with handlers passed through a ref, and `PhotoViewer` is lazy-loaded after the first photo is opened. | Owner's request. |
| 20 Dec 2026 | Notifications use the Toast component from 21st.dev (Base UI `@base-ui/react/toast`): they stack and shrink toward the back, widen when the pointer is over them (the timer pauses), and can be swiped to close. The shape stays Nimbus's `ToastCard` (tones blue, green, yellow, red). Every toast has a countdown bar that shrinks, then the toast disappears by itself: success 4 s, info 6 s, warning and failure 7 s. A finished upload card, like "Image copied", also disappears automatically. A process card has no time limit, and when hidden it shrinks into a bubble so it can still be followed. The notification stack sits on top of the process card. | Owner's request. |
| 20 Dec 2026 | Tile: the "…" button on hover was replaced with a check circle for selecting (white outlined, a 30% black background, filled blue when selected and always shown). The heart uses a 30% black circle without a shadow, subtle but still readable. The right-click menu stays. Viewer: a red delete icon, and scrolling over a video moves the photo like over an image. | Owner's request. |
| 20 Dec 2026 | One `ToastCard` for all notifications and processes (upload, processing, face analysis, import, storage move), stacked in the bottom-right corner. Tones: blue/white for ordinary, green for success, yellow for warning (the `--warning` token), red for failure or danger. Long text wraps, the icon is on the left, the close button on the right, and it pauses while the pointer is over it. A process card has a progress bar and can be hidden into a bubble; the Cancel/Stop buttons are red and ask for confirmation through a modal. Library tiles use the original ratio with no cropping and no zoom (`object-contain`), and the `--radius-thumb` corner stays fixed when selected. Ctrl/Cmd+D clears the selection. The album delete icon is red. A person can be deleted (the card menu and the person page). Hidden items don't appear in Favorites, albums, people, and face portraits. | Owner's request. |
| 20 Dec 2026 | The viewer no longer selects a photo when it closes and a video isn't autoplayed (press play yourself). Zoom by scrolling no longer jumps (the echoed value from the slider is ignored). A selected tile shrinks (scale 0.86, rounded corners) besides the blue ring. The tile ratio is limited to 0.7 to 1.7 so it isn't squashed or cropped too much; thumbnails are 720 px. Renaming: double-click and then type in place, Enter saves, and only then a confirmation dialog (`AskDialog`) appears. Added Select all (Ctrl/Cmd+A and the selection menu). The scroll ruler: thin month lines and long year lines in the right column, the year number in its own column so the needle doesn't cover it, the month capsule outside the number column. | Owner's request. |
| 20 Dec 2026 | The Library grid is row-justified by the photos' original ratios (the server sends `ratios` per day, thumbnails are now 512 px on the longest side without cropping); the last row of each group is as tall as the target. A click opens the viewer, and selecting is through Ctrl/Shift. The selection actions in the header only appear in select mode; a right-click while selecting opens the selection menu. Favoriting several becomes un-favoriting when all of them are already favorites. The time scale, type, and thumbnail size became three separate parts in one filter window; the month picker stays in the header. The right-click menu uses a covering layer: the page can't be touched or scrolled until the menu is closed. A regular delete asks for confirmation (permanently deleted after 30 days). Hidden items can't be favorited, shared, or added to an album (UI and server); the Hide icon became a crossed-out eye. Viewer: the info panel became a column beside the photo (the arrows aren't covered), and the photo has a shadow in the light theme. Empty pages are only an icon, title, and subtitle. Renaming through a double-click on the name and then a confirmation dialog. | Owner's request. |
| 20 Dec 2026 | The selection actions moved to the page header (share, favorite, download, delete, "…"): gray and off while nothing is selected, blue when something is; in the Trash they become restore and permanent delete. The floating bottom bar was removed. A thumbnail size slider (− ○── +) in the Library header. A new `EmptyState`: a dashed card with an icon in a light-blue circle, a title, a hint, and an action. Album and person cards: a border, a `--float` shadow, delete and "…" buttons on hover, a right-click opens `PopupMenu` (208 px wide, 36 px items), renaming in place (`InlineName`, a pencil beside the name) without a dialog. The album and person pages have a back button in the header. The map fills the screen without scrolling. "Archive" became "Hidden" and, together with the Trash, asks for the password (`PasswordGate`); permanent delete asks for the password. Every `Modal` has a close button (X). The info panel follows the theme (not black). | Owner's request. |
| 20 Dec 2026 | The shared action menu `AssetMenu` (Info, Favorite, Copy image, Download, More download options, Create share link, Add to album, Archive, Delete) for right-click, the "…" button in the grid, and the viewer. Grid: click selects, Ctrl/Shift+click, double-click opens, the checkbox was removed. The LIVE mark and its progress became blue (`--color-live: #4da3ff`). `DateScrubber` became a floating capsule. | Owner's request, referring to the iCloud right-click menu. |
| 20 Dec 2026 | `PhotoViewer` was redone to follow the iCloud web capture with the theme colors, plus an advanced download menu, scrolling to move between photos, no zoom on double-click, and a Live Photo that plays when the pointer is over the photo. `DateScrubber`: the active line is always shown, the rail and mark style were updated. | Owner's request. |
| 20 Dec 2026 | `PhotoViewer` became a modal with a row of thumbnails, a full-screen mode, a zoom mode, and a location and date caption. `PhotoTile` got a like button and a video preview on hover. | Owner's request, referring to iCloud web. |
| 20 Dec 2026 | `DateScrubber` went back to the ruler style (not a Google Photos imitation), but with two lines: active (blue) and hover (dark). The logo was exported to `docs/logo` and put in the README. | Owner's request. |
| 20 Dec 2026 | `DateScrubber` was made like Google Photos down to the pixel: month dots, a year pill, a blue line and a short label above it. Text no longer gets selected while dragging. | Owner's request: 100% similar. |
| 20 Dec 2026 | `DateScrubber` became a Google Photos-style ruler and scrolls smoothly following the pointer (no longer jumping per month). The touch area was widened. | Owner's request. |
| 20 Dec 2026 | `MonthPicker`: empty months were removed, and its window can be closed (`display` on a popover element overrides the browser's default `display:none`, so `[&:popover-open]:flex` is used). The gallery refreshes itself whenever the number of processed files changes. | The window couldn't be closed, and slow imports took long to appear. |
| 20 Dec 2026 | Jump to month: a `MonthPicker` calendar button in the header with the years on the left and a month grid with covers on the right, like iCloud Photos web. The thin scroll bar stays as a position indicator. | Owner's request, after observing the iCloud Photos web toolbar. |
| 20 Dec 2026 | `DateScrubber` was simplified into a thin scroll bar like iCloud Photos: no year labels and dots, a marker the length of the visible part, a month capsule when highlighted. | Owner's request, after observing iCloud Photos in the browser. |
| 20 Dec 2026 | The folder/ZIP path is no longer typed: `PathPicker` opens File Explorer. | Owner's request. |
| 20 Dec 2026 | The storage meter (sidebar and the Import page) writes "X free of Y on drive E:\\" and counts it from the drive of the active storage location. | After the data was moved, the numbers still came from DATA_DIR. |
| 20 Dec 2026 | The "Processing N files" card in `ProcessPopup` got a Stop button. | Stuck files couldn't be stopped and blocked the storage move. |
| 20 Dec 2026 | The storage location feature in Settings (`StorageSettings`), one location for all data, and the move progress card in `ProcessPopup`. | Owner's request. |
| 20 Dec 2026 | `DateScrubber`: the month and year capsule follows the pointer when highlighted, and keeps following while dragged. | Owner's request. |
| 20 Dec 2026 | `DateScrubber` was adjusted to Google Photos as observed directly: no panel, only the year label with month dots, the position as a short line, the date capsule on the left. The grid got space on the right. | Owner's request: as similar as possible. |
| 20 Dec 2026 | The default scroll bar was hidden. `DateScrubber` became a timeline with the year label on the right and a position marker and month label on the left. | Owner's request: jump to month like Google Photos. |
| 20 Dec 2026 | The Library header was tidied: the time scale became a segmented control, the type became one filter button with a menu. Jump to month moved to a bar on the right edge (Google Photos style) and the `Dropdown`/`OptionMenu` dropdowns were removed. | Three similar dropdowns felt busy. Each control uses the shape that fits its job: mode, filter, navigation. |
| 20 Dec 2026 | Type and time scale changed from `Segmented` into dropdowns (`Dropdown`, `OptionMenu`), uniform with the month dropdown. The inline display limit dropped from 1280 to 1024 px because three dropdowns are more compact. | Owner's request. |
| 20 Dec 2026 | The type, time scale, and month picker were merged in the header (`ViewControls`), no longer a separate toolbar and button. Below 1280 px it becomes one icon that opens a choice window. The space above the grid went back to 92 px. | Owner's request: one top navbar, compact on narrow screens. |
| 20 Dec 2026 | The type filter and time scale became a floating toolbar below the header. The timeline on the right was replaced with a floating month button that opens a year and month picker, then scrolls to the choice. The space above the grid became 156 px (`pt-39`). | Owner's request: all controls floating like the navbar. |
| 20 Dec 2026 | `DateScrubber` was redesigned as a panel with an accordion of years. Running processes (uploads, processing, face recognition, import) moved to `ProcessPopup` in the bottom-right corner. | Owner's request. |
| 20 Dec 2026 | The active item background (`--accent-soft`) changed from light blue to neutral gray: `#E8EAED` in the light theme, `#37393C` in the dark theme. Active text and icons stay blue. | Owner's request: the active item background shouldn't be blue. |
| 20 Dec 2026 | The glass effect was removed entirely: `glass` and `glass-dark` were replaced by `panel` and `panel-dark` (solid, no blur), and the Glass effect setting was withdrawn. The Nimbus logo in the sidebar is always blue, its text follows the theme (black in light, white in dark). AI photo-content search was removed from the server (the SigLIP model, the `asset_embeddings` table), face recognition stays. | Owner's request: prefers the look with the glass effect off, the logo and text matching the theme. |
| 20 Dec 2026 | The search bar and photo-content search (AI) were withdrawn from the Library. The Library got a type filter (All, Photos, Live, Video) beside the time scale (Day, Month, Year, All) in one control row above the grid. The search bar now only exists in Drive and filters file names in the open folder. | Owner's request: search only for files, photos are filtered by type. |
| 20 Dec 2026 | Search and filters work on the Library page without changing page: typing filters the grid directly (a 350 ms pause), and the URL only changes its query. The `/search` page was removed. The advanced filters became a glass `FilterPanel` (Type, Camera, Date, Photo content, Map area) that applies changes instantly. Active filters show as `FilterChips` that can be released one by one, and the filter button shows the number of active filters. Memories filter the Library instead of opening another page. | Owner's request: don't switch pages while searching, tidy the advanced filters. |
| 20 Dec 2026 | Search moved into a pill `SearchBar` in the Library header (on a phone, one row above the grid) with an advanced Filter button to `/search`. The "Search" item was removed from the sidebar. The `/` shortcut focuses that field. The Settings page was made (theme, glass effect, Live Photo autoplay, a red Sign out). The Day / Month / Year / All time scale labels were fixed. | Owner's request. Before, the `photos.zooms.*` and `nav.settings` text showed raw and Settings had no page. |
| 20 Dec 2026 | All icons and the back button became blue. The color per action was withdrawn except green (accept) and red (delete). The per-space `data-tone` was removed, `--accent` is always blue. | Owner's request: too colorful, back to blue like at the start. |
| 20 Dec 2026 | The palette was changed to the Google Photos and iCloud Photos style: a `#F8FAFD` background, neutral gray, a `#1A73E8` accent, a dark mode charcoal `#131314`. Buttons and sidebar items became pills. Liquid glass was kept, with a 30 px blur and 190% saturation. | Owner's request: similar to iCloud and Google Photos, still liquid glass. |
| 20 Dec 2026 | (Superseded by the row above) The button color per action: Share purple, Album amber, Favorites pink. | The owner's request at the time: not only blue and white. |
| 20 Dec 2026 | Dark mode uses the same color fills as light mode, white text, no light pastels. | Light pastels in dark mode felt odd. |
