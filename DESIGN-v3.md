# DESIGN-v3.md — Monochrome Architectural Design System

This specification defines the complete visual design system used by this application. Import this document into any React + TypeScript + Tailwind CSS v4 project to replicate the exact monochrome aesthetic, token architecture, typography, spatial rhythm, motion rules, and component patterns.

---

## 1. Aesthetic Philosophy & Core Rules

1. **Achromatic Light & Dark Polarity**
   - **Light mode**: Crisp `#ffffff` primary canvas, `#fafafa` navigation chrome, `#f5f5f5` subtle input/track fills, and `#171717` high-contrast ink.
   - **Dark mode**: Matte `#0a0a0a` primary canvas, `#0f0f0f` navigation chrome, `#121212` card surfaces, `#141414` subtle fills, and `#ffffff` / `#f5f5f5` ink.
   - **High-contrast CTA inversion**: Primary accents (`--accent-bg` / `--accent-fg`) invert cleanly between `#171717` on `#ffffff` (light) and `#ffffff` on `#0a0a0a` (dark).
2. **Zero Drop Shadows — Hairline Borders Only**
   - Never use `box-shadow`, `shadow-*`, gradients, or decorative/neon glows on cards, menus, modals, or buttons.
   - Establish depth and structure strictly through **1px hairline borders** (`border-line`, `border-line-subtle`, `border-line-strong`) and subtle surface luminance steps (`canvas` → `sidebar` / `faint` → `surface` → `subtle` → `elevated`).
   - Floating overlays (dropdowns, popovers, context menus, toasts, scrims) rely on `1px` `border-line` plus backdrop translucency (`bg-surface-glass backdrop-blur-md` or `bg-backdrop backdrop-blur-xs`) instead of shadows.
3. **Strict Semantic Color Discipline**
   - Keep the entire interface monochrome. Reserve color **exclusively** for destructive/error semantics (`--danger-*`, muted rose tones) and user media.
   - Never add decorative colored badges, gradients, multi-hue charts, or colored brand accents. Charts, gauges, meters, and sparklines are strictly monochrome (`--accent-bg`, `--text-strong`, `--text-dim`, `--border-default`).
4. **Tabular Monospace Precision**
   - Every metric, counter, timestamp, badge, keyboard shortcut (`<Kbd>`), ID, latency readout, pagination counter, price, status code, and uppercase section eyebrow uses `font-mono` paired with `tabular-nums`.
5. **Keyboard-First & Accessible**
   - Universal keyboard shortcuts: `⌘K` / `Ctrl+K` for command palette, `/` to focus primary search, `Esc` to dismiss modals, drawers, popovers, and menus with focus restoration to the trigger.
   - High-visibility `:focus-visible` outlines (`2px solid var(--border-focus)` with `2px` offset), WCAG AA contrast across both themes, and global `prefers-reduced-motion: reduce` support.

---

## 2. Fonts & Theme Bootstrapping (`index.html`)

Load `Plus Jakarta Sans`, `DM Sans`, and `JetBrains Mono` in `<head>`, and include the synchronous inline theme script before first paint to prevent Light/Dark flash (FOUC). Replace `app_theme` with any storage key desired for the target project.

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link
  href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..700;1,9..40,400..700&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap"
  rel="stylesheet"
/>
<script>
  (function () {
    try {
      var theme = localStorage.getItem('app_theme');
      var prefersDark =
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (theme === 'dark' || (!theme && prefersDark)) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    } catch (e) {}
  })();
</script>
```

Theme toggling updates `localStorage` and toggles the `.dark` class on `document.documentElement`:

```ts
document.documentElement.classList.toggle('dark', theme === 'dark');
```

---

## 3. Complete CSS Tokens & Tailwind v4 Theme (`src/index.css`)

Copy this stylesheet verbatim as the single source of truth for all colors, fonts, font sizes, layout metrics, radii, base rules, scrollbars, and reduced-motion overrides.

```css
@import "tailwindcss";
@custom-variant dark (&:where(.dark, .dark *));

:root {
  /* Surfaces & Backgrounds */
  --bg-canvas: #ffffff;
  --bg-sidebar: #fafafa;
  --bg-surface: #ffffff;
  --bg-subtle: #f5f5f5;
  --bg-subtle-soft: rgba(245, 245, 245, 0.8);
  --bg-faint: rgba(250, 250, 250, 0.5);
  --bg-muted: #f5f5f5;
  --bg-hover: #f5f5f5;
  --bg-hover-strong: rgba(229, 229, 229, 0.7);
  --bg-elevated: #ffffff;
  --bg-surface-glass: rgba(255, 255, 255, 0.95);
  --bg-banner-pill: rgba(255, 255, 255, 0.9);
  --bg-backdrop: rgba(0, 0, 0, 0.35);

  /* Borders */
  --border-default: #e5e5e5;
  --border-subtle: rgba(229, 229, 229, 0.7);
  --border-strong: #d4d4d4;
  --border-focus: #171717;

  /* Typography Colors */
  --text-strong: #171717;
  --text-primary: #171717;
  --text-secondary: #404040;
  --text-muted: #525252;
  --text-subtle: #737373;
  --text-faint: #a3a3a3;
  --text-dim: #d4d4d4;

  /* Primary Accent & Semantic Danger */
  --accent-bg: #171717;
  --accent-hover: #262626;
  --accent-fg: #ffffff;
  --danger-bg: rgba(255, 241, 242, 0.9);
  --danger-bg-soft: rgba(255, 241, 242, 0.65);
  --danger-bg-hover: #ffe4e6;
  --danger-border: rgba(254, 205, 211, 0.8);
  --danger-text: #881337;
  --danger-text-muted: #be123c;
  --danger-icon: #be123c;

  /* Typography */
  --font-display: "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif;
  --font-sans: "DM Sans", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;

  /* Font Sizes */
  --font-size-2xs: 0.6875rem;
  --font-size-xs: 0.75rem;
  --font-size-sm: 0.875rem;
  --font-size-base: 1rem;
  --font-size-lg: 1.125rem;
  --font-size-2xl: 1.5rem;
  --font-size-3xl: 1.875rem;
  --font-size-4xl: 2.25rem;
  --font-size-5xl: 3rem;

  /* Layout & Spatial Rhythm */
  --titlebar-height: 2rem;
  --sidebar-width: 16.25rem;
  --space-page-x: 1.5rem;
  --space-page-x-lg: 2rem;
  --space-card: 1.5rem;
  --space-section: 2rem;

  /* Radii */
  --radius-xs: 0.25rem;
  --radius-sm: 0.375rem;
  --radius-md: 0.5rem;
  --radius-lg: 0.75rem;
  --radius-xl: 1rem;
}

.dark {
  /* Surfaces & Backgrounds */
  --bg-canvas: #0a0a0a;
  --bg-sidebar: #0f0f0f;
  --bg-surface: #121212;
  --bg-subtle: #141414;
  --bg-subtle-soft: #141414;
  --bg-faint: #0f0f0f;
  --bg-muted: #181818;
  --bg-hover: #1f1f1f;
  --bg-hover-strong: #1f1f1f;
  --bg-elevated: #242424;
  --bg-surface-glass: rgba(20, 20, 20, 0.95);
  --bg-banner-pill: rgba(10, 10, 10, 0.9);
  --bg-backdrop: rgba(0, 0, 0, 0.65);

  /* Borders */
  --border-default: #262626;
  --border-subtle: rgba(38, 38, 38, 0.7);
  --border-strong: #404040;
  --border-focus: #d4d4d4;

  /* Typography Colors */
  --text-strong: #ffffff;
  --text-primary: #f5f5f5;
  --text-secondary: #d4d4d4;
  --text-muted: #a3a3a3;
  --text-subtle: #a3a3a3;
  --text-faint: #737373;
  --text-dim: #525252;

  /* Primary Accent & Semantic Danger */
  --accent-bg: #ffffff;
  --accent-hover: #e5e5e5;
  --accent-fg: #0a0a0a;
  --danger-bg: rgba(76, 5, 25, 0.45);
  --danger-bg-soft: rgba(76, 5, 25, 0.3);
  --danger-bg-hover: rgba(76, 5, 25, 0.6);
  --danger-border: rgba(159, 18, 57, 0.6);
  --danger-text: #ffe4e6;
  --danger-text-muted: #fda4af;
  --danger-icon: #fda4af;
}

@theme inline {
  --color-canvas: var(--bg-canvas);
  --color-sidebar: var(--bg-sidebar);
  --color-surface: var(--bg-surface);
  --color-subtle: var(--bg-subtle);
  --color-subtle-soft: var(--bg-subtle-soft);
  --color-faint: var(--bg-faint);
  --color-muted: var(--bg-muted);
  --color-hover: var(--bg-hover);
  --color-hover-strong: var(--bg-hover-strong);
  --color-elevated: var(--bg-elevated);
  --color-surface-glass: var(--bg-surface-glass);
  --color-banner-pill: var(--bg-banner-pill);
  --color-backdrop: var(--bg-backdrop);

  --color-line: var(--border-default);
  --color-line-subtle: var(--border-subtle);
  --color-line-strong: var(--border-strong);
  --color-line-focus: var(--border-focus);

  --color-ink-strong: var(--text-strong);
  --color-ink: var(--text-primary);
  --color-ink-secondary: var(--text-secondary);
  --color-ink-muted: var(--text-muted);
  --color-ink-subtle: var(--text-subtle);
  --color-ink-faint: var(--text-faint);
  --color-ink-dim: var(--text-dim);

  --color-accent: var(--accent-bg);
  --color-accent-hover: var(--accent-hover);
  --color-accent-fg: var(--accent-fg);

  --color-danger-bg: var(--danger-bg);
  --color-danger-soft: var(--danger-bg-soft);
  --color-danger-hover: var(--danger-bg-hover);
  --color-danger-line: var(--danger-border);
  --color-danger-ink: var(--danger-text);
  --color-danger-muted: var(--danger-text-muted);
  --color-danger-icon: var(--danger-icon);

  --font-display: var(--font-display);
  --font-sans: var(--font-sans);
  --font-mono: var(--font-mono);

  --text-2xs: var(--font-size-2xs);
  --text-2xs--line-height: 1rem;
  --text-xs: var(--font-size-xs);
  --text-sm: var(--font-size-sm);
  --text-base: var(--font-size-base);
  --text-lg: var(--font-size-lg);
  --text-2xl: var(--font-size-2xl);
  --text-3xl: var(--font-size-3xl);
  --text-4xl: var(--font-size-4xl);
  --text-5xl: var(--font-size-5xl);

  --radius-xs: var(--radius-xs);
  --radius-sm: var(--radius-sm);
  --radius-md: var(--radius-md);
  --radius-lg: var(--radius-lg);
  --radius-xl: var(--radius-xl);
}

@layer base {
  html,
  body,
  #root {
    height: 100%;
    width: 100%;
    margin: 0;
    padding: 0;
    overflow: hidden;
    background-color: var(--bg-canvas);
    color: var(--text-primary);
    font-family: var(--font-sans);
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }

  * {
    border-color: var(--border-default);
  }

  h1,
  h2,
  h3,
  h4 {
    font-family: var(--font-display);
    color: var(--text-strong);
  }

  :focus-visible {
    outline: 2px solid var(--border-focus);
    outline-offset: 2px;
  }
}

.tabular-nums {
  font-variant-numeric: tabular-nums;
}

.no-scrollbar {
  -ms-overflow-style: none;
  scrollbar-width: none;
}

.no-scrollbar::-webkit-scrollbar {
  display: none;
}

.custom-scrollbar {
  scrollbar-width: thin;
  scrollbar-color: var(--border-strong) transparent;
}

.custom-scrollbar::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}

.custom-scrollbar::-webkit-scrollbar-thumb {
  background-color: var(--border-strong);
  border-radius: 9999px;
}

.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background-color: var(--text-faint);
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

---

## 4. Semantic Token Reference

Always use the semantic Tailwind classes generated by `@theme inline`—never hardcode raw hex values or default Tailwind color scales (`bg-neutral-*`, `text-gray-*`, `bg-zinc-*`) inside components.

| Token Class | Role | Light | Dark |
| --- | --- | --- | --- |
| `bg-canvas` | App viewport background | `#ffffff` | `#0a0a0a` |
| `bg-sidebar` | Top header, sidebar rail, footer band, matrix header | `#fafafa` | `#0f0f0f` |
| `bg-surface` | Cards, modals, drawers, dropdown triggers | `#ffffff` | `#121212` |
| `bg-subtle` | Inputs, segmented tracks, skeleton blocks, avatars, code bodies | `#f5f5f5` | `#141414` |
| `bg-subtle-soft` | AspectRatio frames, media stage, lightbox plate wells | `rgba(245,245,245,0.8)` | `#141414` |
| `bg-faint` | Inset panels, table toolbars/headers, dashed dropzones, fieldsets | `rgba(250,250,250,0.5)` | `#0f0f0f` |
| `bg-muted` | Neutral alert banners, bordered badges, default chips | `#f5f5f5` | `#181818` |
| `bg-hover` | Hover surface for buttons, table rows, menu items | `#f5f5f5` | `#1f1f1f` |
| `bg-hover-strong` | Active nav pill, selected menu option, highlighted command row | `rgba(229,229,229,0.7)` | `#1f1f1f` |
| `bg-elevated` | Active segmented control tab | `#ffffff` | `#242424` |
| `bg-surface-glass` | Floating menus, popovers, toasts, sticky subheaders (`backdrop-blur-md`) | `rgba(255,255,255,0.95)` | `rgba(20,20,20,0.95)` |
| `bg-banner-pill` | Over-media badges & hover expand icons | `rgba(255,255,255,0.9)` | `rgba(10,10,10,0.9)` |
| `bg-backdrop` | Modal / drawer / tour overlay scrim (`backdrop-blur-xs`) | `rgba(0,0,0,0.35)` | `rgba(0,0,0,0.65)` |
| `border-line` | Primary 1px structural borders | `#e5e5e5` | `#262626` |
| `border-line-subtle` | Inner dividers (`divide-line-subtle`, header/footer hairlines) | `rgba(229,229,229,0.7)` | `rgba(38,38,38,0.7)` |
| `border-line-strong` | Dashed dropzones, unchecked checkboxes/radios/switches, `<kbd>` | `#d4d4d4` | `#404040` |
| `border-line-focus` | Input focus border, active stepper/TOC/pricing/spotlight border | `#171717` | `#d4d4d4` |
| `text-ink-strong` | Headings, primary labels, active nav text | `#171717` | `#ffffff` |
| `text-ink` | Form input values, primary body | `#171717` | `#f5f5f5` |
| `text-ink-secondary` | Card body copy, outline button text, badge text, code text | `#404040` | `#d4d4d4` |
| `text-ink-muted` | Input labels, descriptions, inactive nav items | `#525252` | `#a3a3a3` |
| `text-ink-subtle` | Subtitles, helper copy, inactive tabs, timestamps | `#737373` | `#a3a3a3` |
| `text-ink-faint` | Placeholders, uppercase micro-labels, table headers, utility icons | `#a3a3a3` | `#737373` |
| `text-ink-dim` | Inactive stars, resting bar chart columns (light), 404/503 display digits | `#d4d4d4` | `#525252` |
| `bg-accent` / `text-accent-fg` | Primary buttons, checked states, active indicators, tooltips | `#171717` / `#ffffff` | `#ffffff` / `#0a0a0a` |
| `bg-danger-*` / `border-danger-line` / `text-danger-*` | Danger buttons, error banners, validation errors, destructive actions | Rose tint on light | Deep rose on dark |

*(For SVG elements and `<canvas>` strokes that need CSS variable strings directly, reference `var(--text-strong)`, `var(--text-primary)`, `var(--border-default)`, `var(--border-subtle)`, `var(--bg-surface)`, and `var(--accent-bg)`.)*

---

## 5. Typography System

- **Display (`font-display`)**: `Plus Jakarta Sans` — Headings (`h1`–`h4`), app title, card/modal/drawer titles, and hero headlines. Pair with `tracking-tight` and `text-ink-strong`.
  - Hero headline: `font-display text-3xl sm:text-4xl font-bold tracking-tight text-ink-strong leading-[1.15]`
  - Section heading (`h2`): `font-display text-xl font-semibold tracking-tight text-ink-strong`
  - Modal title: `font-display text-lg font-semibold tracking-tight text-ink-strong`
  - Card / Drawer title: `font-display text-base font-semibold text-ink-strong`
  - Sub-card / Fieldset title: `font-display text-sm font-semibold text-ink-strong`
- **Body & Controls (`font-sans`)**: `DM Sans` — Default document font.
  - Standard input, button, and body text: `text-sm` (`14px`)
  - Compact buttons, labels, table cells, descriptions, secondary copy: `text-xs` (`12px`, `leading-5` or `leading-relaxed`)
- **Data, Metadata & Labels (`font-mono`)**: `JetBrains Mono` — Always pair numbers with `tabular-nums`.
  - Eyebrow / Table Header / Divider Label / TOC Group: `font-mono text-2xs uppercase tracking-wider text-ink-faint`
  - Status badges, chips, keycaps (`<Kbd>`), timestamps, character counters: `font-mono text-2xs tabular-nums`
  - KPI stat values & pricing figures: `font-mono text-2xl` or `text-3xl font-semibold tabular-nums text-ink-strong`
  - Large status codes (404 / 503): `font-mono text-4xl font-semibold tabular-nums text-ink-dim`

---

## 6. Layout Shell, Spacing & Radius Scale

### App Shell
Lock the root frame to the viewport and scroll inside `<main>`:

```tsx
<div className="h-screen w-screen overflow-hidden flex flex-col bg-canvas">
  <header className="h-14 px-6 sm:px-8 bg-sidebar border-b border-line flex items-center justify-between gap-4 shrink-0 select-none">
    {/* Brand/title on left; compact command trigger (⌘K) and theme toggle on right */}
  </header>
  <main className="relative flex-1 min-h-0 overflow-y-auto bg-canvas">
    {children}
  </main>
</div>
```

### Page Content & Grid Rhythm
- **Page container**: `max-w-7xl mx-auto px-6 sm:px-10 py-12 sm:py-16`
- **Reading / workspace column**: `max-w-4xl` (when paired with a `w-60 shrink-0 sticky top-10 max-h-[calc(100vh-7rem)] overflow-y-auto custom-scrollbar` right-hand table of contents on `lg+`, `gap-12`)
- **Sidebar rail** (when used): `w-60` to `w-[16.25rem]` (`240px`–`260px`), `bg-sidebar border-r border-line`
- **Vertical rhythm**: `space-y-20` between major page sections; `space-y-4` to `space-y-8` inside panels; `gap-4` for multi-column grids (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-3` or `lg:grid-cols-4`).
- **Card padding**: `p-6` standard (`p-7 sm:p-9` for spacious panels; `p-8 sm:p-12` for hero sections).

### Corner Radius Discipline
- `rounded-xs` (`4px`): Checkboxes, inline markdown `<code>`, small remove buttons.
- `rounded-sm` (`6px`): `StatusBadge`, `Chip`, `<Kbd>`, `xs` IconButton, inline table edit inputs, meter tracks, color swatches, bar chart top caps (`rounded-t-sm`), tooltips.
- `rounded-md` (`8px`): `sm` Button (`h-8`), `sm`/`md` IconButton, navbar items, tree nodes, calendar days, segmented tab buttons, dropdown/command menu rows.
- `rounded-lg` (`12px`): Default Button (`h-10`), `TextInput`, `PasswordInput`, `TextArea`, `SearchInput`, `SelectDropdown` trigger, `SegmentedControl` outer track, `lg` IconButton, `Stepper` cards, `ToggleGroup`, `NumberInput`, `PinInput`, `EmptyState` icon box.
- `rounded-xl` (`16px`): `Card`, `Modal`, `AlertBanner`, `DataTable` shell, `Accordion`, `Collapsible`, `ListFeed`, `Popover`, `HoverCard`, `Toast`, `FloatingActionButton`, `CodeBlock`, `TreeView`, `ScrollArea`, `AspectRatio`, `SplitPane`, `FormFieldset`, `Drawer` bottom sheet (`rounded-t-xl`).
- `rounded-full`: `Avatar`, `RadioGroup`, `ToggleSwitch`, `ProgressBar`, timeline dots, unread indicator dots, range slider thumbs.

---

## 7. Iconography & Motion

- **Icon Library**: `lucide-react` exclusively.
- **Stroke Weight**: `strokeWidth={1.75}` for all standard UI icons (`2` or `2.25` only for small `11px`–`12px` checkmarks, minus signs, and close marks).
- **Sizing**:
  - `11px`–`13px`: `xs`/`sm` icon buttons, table sort arrows, inline search/clear icons, chip remove icons.
  - `14px`–`15px`: Default button icons, dropdown/accordion chevrons, password toggle, top bar actions.
  - `16px`–`18px`: Search input leading icon, modal close, alert banner icons, empty state icons, upload icon, FAB icons.
- **Motion**:
  - `transition-colors duration-150` on buttons, inputs, checkboxes, switches, and links.
  - `transition-transform duration-150` on disclosure chevrons (`rotate-180`) and switch thumbs.
  - `transition-colors duration-100` on high-frequency menu items.
  - `transition-all duration-200` on progress bar and meter fills.

---

## 8. Component Recipes

### Actions (`Button`, `IconButton`, `SplitButton`, `FloatingActionButton`, `ToggleGroup`)
- **`Button`**: `inline-flex items-center justify-center font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:pointer-events-none`
  - Sizes: `default` (`h-10 px-4 text-sm rounded-lg gap-2`), `sm` (`h-8 px-3 text-xs rounded-md gap-1.5`).
  - Variants:
    - `primary`: `bg-accent text-accent-fg border border-transparent hover:bg-accent-hover`
    - `secondary`: `bg-surface text-ink-strong border border-line hover:bg-hover`
    - `outline`: `bg-transparent text-ink-secondary border border-line hover:bg-hover hover:text-ink-strong`
    - `danger`: `bg-danger-soft text-danger-ink border border-danger-line hover:bg-danger-hover`
  - Loading: `<Loader2 size={14} strokeWidth={1.75} className="animate-spin shrink-0" />` with `disabled` and `aria-busy="true"`.
- **`IconButton`**: `xs` (`h-6 w-6`), `sm` (`h-7 w-7`), `md` (`h-8 w-8`), `lg` (`h-9 w-9`); variants `outline`, `surface`, `ghost`, `solid`; default `rounded-md`. Always set `aria-label` and `title`.
- **`SplitButton`**: Joined `h-10 px-4` primary action + `h-10 w-9 border-l` chevron trigger (`border-accent-fg/20` on `primary`, `border-line` on `outline`) opening a `bg-surface-glass backdrop-blur-md` menu.
- **`FloatingActionButton`**: `h-12 w-12` (or `h-12 px-5` extended) `rounded-xl bg-accent text-accent-fg border border-line-strong hover:bg-accent-hover`.
- **`ToggleGroup`**: `inline-flex rounded-lg border border-line bg-surface divide-x divide-line overflow-hidden`; buttons `h-9 px-3.5 text-xs font-medium` (`bg-accent text-accent-fg` when pressed).

### Form Inputs & Pickers
- **Label**: `block text-xs font-medium text-ink-muted` above `space-y-1.5`.
- **`TextInput` / `PasswordInput` / `TextArea`**: `w-full h-10 px-3 rounded-lg border border-line bg-subtle text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-line-focus` (error swaps `border-line` for `border-danger-line` + `text-xs text-danger-muted`; hint uses `text-xs text-ink-faint`; `TextArea` uses `min-h-24 p-3`).
- **`SearchInput`**: Leading `<Search size={16} />` at `left-3`, trailing clear button when non-empty, or `<kbd>/</kbd>` badge (`px-1.5 py-0.5 rounded-sm border border-line-strong bg-surface font-mono text-2xs text-ink-faint`) when empty.
- **`CopyField`**: `flex items-center rounded-lg border border-line bg-subtle overflow-hidden` with `font-mono text-xs tabular-nums` readonly input and `h-10 px-3 border-l border-line bg-surface hover:bg-hover` copy button.
- **`NumberInput` / `PinInput` / `Rating`**:
  - `NumberInput`: `inline-flex items-center rounded-lg border border-line bg-surface` with `h-10 w-10` `-`/`+` buttons and `w-16` centered `font-mono tabular-nums` input.
  - `PinInput`: `h-11 w-10 rounded-lg border border-line bg-subtle text-center font-mono text-base font-semibold tabular-nums text-ink-strong focus:border-line-focus`.
  - `Rating`: `Star` icons (`text-ink-strong` filled vs `text-ink-dim` outline) + `font-mono text-xs tabular-nums` score.
- **`SelectDropdown` / `MultiSelect` / `Combobox`**:
  - Trigger: `h-10` (or `min-h-10 py-1.5` chip tray for `MultiSelect`), `rounded-lg border border-line bg-surface` (or `bg-subtle` for `Combobox`).
  - Menu: `p-1 rounded-lg border border-line bg-surface-glass backdrop-blur-md`; options `px-2.5 py-2 rounded-md text-xs` (`bg-hover-strong text-ink-strong font-medium` when selected).
- **`Calendar` / `DatePicker` / `TimePicker` / `ColorPicker`**:
  - Calendar grid: `grid-cols-7 gap-1`, weekday headers `font-mono text-2xs text-ink-faint`, day buttons `h-8 rounded-md font-mono text-xs tabular-nums` (`bg-accent text-accent-fg` selected).
  - ColorPicker: `h-10 w-10 rounded-lg` native swatch + `w-28` hex input + `h-6 w-6 rounded-sm` monochrome preset swatches (`#ffffff` to `#0a0a0a`).
- **`RangeSlider` / `FileUpload`**:
  - Slider: `h-1.5 rounded-full bg-subtle border border-line-subtle` track, `bg-accent` fill, `h-4 w-4 rounded-full bg-surface border-2 border-line-focus` thumb.
  - Upload dropzone: `rounded-xl border border-dashed border-line-strong bg-faint hover:bg-hover p-5 text-center` (`border-line-focus bg-hover` while dragging).

### Selection Controls
- **`Checkbox`**: `h-4 w-4 rounded-xs border` — active (`bg-accent border-transparent text-accent-fg`), inactive (`bg-surface border-line-strong hover:border-line-focus`).
- **`RadioGroup`**: `h-4 w-4 rounded-full border` with inner `h-2 w-2 rounded-full bg-accent` dot when selected.
- **`ToggleSwitch`**: Track `h-6 w-11 rounded-full border` (`bg-accent border-transparent` on vs `bg-subtle border-line-strong` off); thumb `h-4 w-4 rounded-full` (`translate-x-5.5 bg-accent-fg` vs `translate-x-1 bg-ink-muted`).
- **`SegmentedControl`**: `inline-flex items-center p-1 rounded-lg bg-subtle border border-line gap-1`; active `h-8 px-3 rounded-md text-xs font-medium bg-elevated text-ink-strong border border-line-subtle`.

### Editors & Rich Content
- **`RichTextEditor` / `MarkdownEditor` / `MentionsInput`**:
  - Editor frame: `rounded-xl border border-line bg-surface`, toolbar header `bg-faint border-b border-line`, inline slash/mention popovers `bg-surface-glass backdrop-blur-md`.
  - Inline code: `px-1.5 py-0.5 rounded-xs bg-subtle border border-line font-mono text-xs text-ink-strong`.
  - Blockquote: `pl-3 border-l-2 border-line-strong text-xs italic text-ink-muted` (or `w-0.5 bg-line-focus rounded-full` left accent bar).
- **`CodeBlock`**: `rounded-xl border border-line bg-subtle overflow-hidden` with `h-10 px-4 border-b border-line bg-surface` filename/copy header.

### Navigation & Menus
- **`TopNavbar`**: `h-14 px-4 rounded-xl border border-line bg-surface`; active item `bg-hover-strong text-ink-strong`, inactive `text-ink-muted hover:bg-hover hover:text-ink-strong`.
- **`SidebarRail`**: `w-60 rounded-xl border border-line bg-sidebar` with `h-12 px-4 border-b border-line` header and `h-8 px-2.5 rounded-md text-xs` nav buttons.
- **`Tabs`**: `border-b border-line flex items-center gap-5`; active tab shows bottom `h-0.5 bg-accent` underline + optional `font-mono text-2xs tabular-nums text-ink-faint` count.
- **`Breadcrumbs` / `Pagination` / `Stepper`**:
  - `Pagination`: `h-8 min-w-8 px-2 rounded-md border font-mono text-xs tabular-nums` (`bg-accent text-accent-fg border-transparent` active).
  - `Stepper`: `p-3.5 rounded-lg border` (`border-line-focus bg-surface` active vs `border-line bg-faint` inactive) with `h-6 w-6 rounded-sm font-mono text-2xs tabular-nums` step square.
- **`CommandMenu`**: `pt-[14vh]`, `max-w-lg rounded-xl border border-line bg-surface`, `h-12 px-4 border-b border-line` search input with `<kbd>Esc</kbd>`, `max-h-72 p-1.5` list (`bg-hover-strong text-ink-strong` active row).
- **`StickyTOC`**: `border-l border-line` rail with `-ml-px border-l-2 pl-3 py-1 text-xs` items (`border-line-focus text-ink-strong font-medium` when active).

### Data Display, Feedback & Structural Containers
- **`Card` / `FormFieldset` / `EmptyState`**:
  - `Card`: `rounded-xl border border-line bg-surface p-6 flex flex-col justify-between gap-4`; optional footer `pt-4 border-t border-line-subtle`.
  - `FormFieldset`: `rounded-xl border border-line bg-faint p-5 space-y-4` with tabular character counter (`text-danger-muted` on overflow).
  - `EmptyState`: `rounded-xl border border-dashed border-line-strong bg-faint px-6 py-12 text-center` with `h-10 w-10 rounded-lg border border-line bg-surface` icon tile.
- **`DataTable`**: `rounded-xl border border-line bg-surface overflow-hidden`; toolbar & `<thead>` on `bg-faint border-b border-line`; headers `font-mono text-2xs uppercase tracking-wider text-ink-faint`; rows `divide-y divide-line-subtle` (`bg-subtle` selected, `hover:bg-hover`).
- **`StatCard` & Monochrome Charts**:
  - `StatCard`: `rounded-xl border border-line bg-surface p-6`, `font-mono text-2xl font-semibold tabular-nums` metric, optional bordered `text-2xs` delta badge.
  - `BarChart`: `bg-ink-dim dark:bg-ink-faint` resting bars transitioning to `bg-accent` on hover.
  - `LineChart` / `Sparkline`: `1.5px`–`1.75px` `var(--text-strong)` polyline, `var(--border-default)` baseline, `var(--border-subtle)` dashed gridline, `var(--bg-surface)` data dots.
  - `ProgressRing`: `var(--border-default)` track circle, `var(--accent-bg)` progress arc (`strokeLinecap="round"`), centered `font-mono text-xs font-semibold tabular-nums`.
- **`StatusBadge` / `Chip` / `Avatar`**:
  - `StatusBadge`: `font-mono text-2xs leading-4 tracking-tight tabular-nums whitespace-nowrap`; `bordered` (`px-1.5 py-0.5 rounded-sm bg-muted border border-line text-ink-secondary`, or `danger` tokens) and `plain`.
  - `Chip`: `h-7 px-2.5 rounded-sm border font-mono text-2xs tabular-nums` (`bg-accent text-accent-fg border-transparent` when selected, `bg-muted border-line text-ink-secondary` default).
  - `Avatar`: `rounded-full border border-line bg-subtle font-mono font-medium text-ink-strong` (`xs` `h-6`, `sm` `h-8`, `md` `h-10`, `lg` `h-12`), overlapping groups via `-space-x-2`.
- **`AlertBanner` / `ToastViewport` / `Skeleton` / `ProgressBar` / `Meter`**:
  - `AlertBanner`: `rounded-xl border p-4`; `neutral` (`bg-muted border-line`), `danger` (`bg-danger-bg border-danger-line text-danger-ink`), `retry` (`bg-faint border-line` + outline retry button).
  - `ToastViewport`: Fixed `bottom-4 right-4 w-88`, `rounded-xl border p-3.5 backdrop-blur-md bg-surface-glass border-line` (or `bg-danger-bg border-danger-line`).
  - `Skeleton`: `rounded-md bg-subtle animate-pulse`.
- **`Modal` / `Drawer` / `Popover` / `Tooltip` / `HoverCard` / `OnboardingTour` / `ImageViewer`**:
  - `Modal`: `fixed inset-0 z-50`, scrim `bg-backdrop backdrop-blur-xs`, panel `rounded-xl border border-line bg-surface p-6` (`max-w-lg` or `max-w-2xl`).
  - `Drawer`: `w-96 max-w-[90vw]` (`left`/`right`) or `max-h-[80vh] rounded-t-xl border-t` (`bottom`), `bg-surface border-line`.
  - `Tooltip`: `px-2.5 py-1 rounded-sm bg-accent text-accent-fg font-mono text-2xs whitespace-nowrap`.
  - `OnboardingTour`: `border-2 border-line-focus` target highlight ring + `w-80 rounded-xl border border-line bg-surface p-5` step card.
  - `ImageViewer`: Fullscreen `bg-backdrop backdrop-blur-sm` lightbox with `h-14 bg-surface/95 backdrop-blur-md` header and footer bars.
- **`Accordion` / `Collapsible` / `MasonryGrid` / `SplitPane` / `ScrollArea` / `AspectRatio` / `HorizontalSlider`**:
  - `Accordion` / `Collapsible`: `rounded-xl border border-line bg-surface divide-y divide-line-subtle`.
  - `SplitPane`: `h-44 rounded-xl border border-line bg-surface flex` with `w-2 border-x border-line bg-subtle hover:bg-hover-strong cursor-col-resize` separator.
  - `MasonryGrid`: `columns-1 sm:columns-2 lg:columns-3 gap-4 space-y-4` with `break-inside-avoid rounded-xl border border-line bg-surface p-5` items.
  - `HorizontalSlider`: Overflow-aware external `lg:-left-11` / `lg:-right-11` `lg` surface `IconButton` chevrons over `flex gap-4 overflow-x-auto no-scrollbar scroll-smooth`.

---

## 9. Replication Checklist & Anti-Patterns

When applying this design system to another application:
1. **Copy the `<head>` fonts and synchronous theme script** into `index.html`, and copy the **full CSS token stylesheet** into `src/index.css`.
2. **Use semantic token classes exclusively** (`bg-canvas`, `bg-sidebar`, `bg-surface`, `bg-subtle`, `bg-faint`, `border-line`, `text-ink-*`, `bg-accent`) across every component and view.
3. **Avoid these anti-patterns**:
   - Do **not** add `shadow-sm`, `shadow-md`, `shadow-lg`, gradients, or colored glows anywhere—use `1px` `border-line` and luminance steps instead.
   - Do **not** introduce brand accent colors (blue, indigo, emerald, amber, purple) for primary buttons, charts, badges, or focus rings—keep everything monochrome except `danger` states.
   - Do **not** turn rectangular controls (`rounded-lg` buttons/inputs, `rounded-sm` badges/chips) into full pills (`rounded-full` is strictly reserved for avatars, switches, radios, progress bars, and small status dots).
   - Do **not** render numeric metrics, prices, tables, counters, or timestamps without `font-mono tabular-nums`.
   - Do **not** omit `Esc` dismissal, focus restoration, `:focus-visible` outlines, or `prefers-reduced-motion` support.
