# Design: Sitebuilder

The locked design system for every Sitebuilder screen **except the editor**
(`/editor/:id` and `/code`). Every change to those screens reads this file
first; when a screen needs something this file does not allow, amend this
file, do not override it locally.

Implementation, under `<html data-surface="app">` (set by
`frontend/src/ui/surface.js`):

- `frontend/src/ui/studio.css`: the dashboard (Home, My sites, Favorites,
  Explore, Blocks, Profile, search, public profiles) and its dialogs. Every
  rule needs an `st` root (`StudioShell`, `StudioDialog`) and every class
  starts with `st-`. The rules are unlayered, so they win over Tailwind
  utilities: a screen built with utilities inside the shell goes in
  `.st-plain`, and a dialog built with them is rendered outside the root.
- `frontend/src/ui/admin.css`: Settings and Admin, inside `.st-plain`.
- `frontend/src/ui/app-surface.css`: the `--studio-*` tokens and the shared
  buttons and fields of every other app screen.
- `frontend/src/index.css`, `.preview-*`: the bar above a previewed site.

The editor keeps the studio theme in `frontend/src/index.css` untouched.

Direction set by the owner on 2026-12-28: the dashboard looks like the owner's
Studio demo (`06-studyo-tam-demo.html`, kept outside the repository). A calm,
flat workspace on Slate neutrals with one Indigo action colour and Jade status
dots. Two layouts share the class names, and the breakpoint is 921px in both
`studio.css` and `utils/useCompactDashboard.js`:

- **From 921px**: a collapsible sidebar with the logo, a top bar, wide pages
  with underline tabs and flat card grids.
- **Below**: a top bar and five tabs along the bottom edge, one column, and
  sheets from the bottom instead of menus and centred dialogs.

```
Dial: ENERGY 1 / RHYTHM 2 / MOTION 1
Reading this as: a web app for people building their own sites, in a
restrained technical language, calm, with a few deliberate breaks.
```

## Genre

modern-minimal (Hallmark). Sans throughout, one restrained accent, flat
surfaces on hairline rules.

## Screen families

- **Front door** (login, register, password reset, review link, 404):
  Split Studio. The form on one side, real proof on the other: the first
  sites of the public feed (pinned first), each opening the live site. No
  drawn product mock-ups. The 404 keeps its Spider-Verse print effect and
  palette: the owner asked for it by name.
- **App** (home, my sites, explore, blocks, favorites, search, profile,
  settings, admin): the shell above. Home is your recent projects beside a
  large preview of the chosen one; lists of sites are flat cards whose picture
  opens a large preview.
- **Viewer** (site preview top bar, public profile): chrome only; the site
  inside `[data-public-site-canvas]` is never styled by this system.

## Theme

One brand colour. Neutrals do the rest.

| Token | Light | Dark | Why |
|---|---|---|---|
| `--studio-accent-fill` | `#3358d4` | `#a7bdff` | The primary button and the underline of the active tab. |
| `--studio-on-fill` | `#ffffff` | `#191d2c` | The words on that button: dark on the pale fill of the dark theme. |
| `--studio-accent-text` | `#3a5bc7` | `#9eb1ff` | Links and active sidebar/nav accents with AA contrast. |
| `--studio-accent-soft` | `#edf2fe` | `#182449` | Quiet tint for the selected sidebar item and selected project row. |
| `--studio-shell` / `--studio-panel` | `#fcfcfd` / `#f9f9fb` | `#111113` / `#18191b` | Crisp light workspace canvas + subtle sidebar rail; dark lifted off `#000`. |
| `--studio-panel-raised` | `#ffffff` | `#18191b` | Cards, fields, top bar, dialogs. |
| `--studio-control` / `-hover` | `#f0f0f3` / `#e8e8ec` | `#212225` / `#272a2d` | Wells and hover surfaces. |
| `--studio-border` / `-strong` | `#e8e8ec` / `#d9d9e0` | `#272a2d` / `#363a3f` | 1px hairlines; strong for field edges. |
| `--studio-text` | `#1c2024` | `#edeef0` | Primary ink. |
| `--studio-text-muted` | `#60646c` | `#b0b4ba` | Secondary text with AA contrast. |
| `--studio-text-faint` | `#646872` | `#989da6` | Captions and metadata passing AA on light and dark surfaces. |
| `--studio-success` | `#208368` | `#3dd68c` | Jade published indicator dot and completion accents. |

Status colours (danger, success, warning, info) are semantic and come from
the studio palette; they mark real state only.

Where the accent may appear: the primary action on a screen, focus, text
links, and the selection frame. Where you are (active nav item, active tab,
selected filter) is shown in ink; only the navigation's active item is in the
accent.

## Typography

- Display (h1 to h3): **Instrument Sans** 500 to 700, tracking `-0.01em`.
  A compact grotesk: long Turkish words fit a heading line, and titles get a
  voice of their own without a second loud style.
- Interface text: **Inter** 400 to 700. Legible at the 12 to 14px sizes a
  tool lives on, with aligned figures (`tabular-nums` on numbers).
- Headings are always roman, never italic. No uppercase labels with wide
  tracking; labels are sentence case at reading size.
- The spotlight's title on Explore, and nothing else: **Newsreader** 400
  (`src/ui/fonts/`).
- All faces are served from the app itself, with the Latin Extended subset.

## Shape and depth

- Radii: controls 6 to 8px, cards 9px, dialogs 12px (18px on top of a phone's
  sheet). Round only for avatars and status dots.
- Cards sit flat on a 1px rule. Shadow is for what floats over the page:
  menus and dialogs.
- Blur: only the sticky header (content scrolls under it) and dialog
  backdrops.

## Dialogs

`StudioDialog` for everything on the dashboard: a centred panel on a desktop,
a sheet on a phone. One opened from another takes its place, so there is only
ever one panel and one dimming. An error is said inside the dialog that caused
it, beside the control it is about; the page's own notice is behind it. A phone
opens a dialog on its close button (a search on its field), so that the
keyboard does not cover it.

## Motion

MOTION 1: hover and focus states only. No page entrance, no card stagger, no
scroll reveals, no endless loops (loading placeholders are static). A few
state transitions stay because they explain the change: menus opening, the
create wizard moving between steps. Easing: `--studio-motion-ease`, never the
browser default `ease`. `prefers-reduced-motion` turns the rest off.

## Microinteractions

- Silent success; toasts only for things you cannot see happen.
- Hover changes one thing (a border or a background), never lift plus shadow
  plus scale.
- Focus rings show instantly and are never animated.

## CTA voice

- Primary: solid accent fill, 6 to 8px radius, no shadow, no gradient. One per
  screen.
- Secondary: raised surface with a strong hairline.
- Destructive and approve actions in admin: outlined in the status colour.
- Arrows only where the action moves you somewhere: "Continue editing", the
  wizard's "Next", the "View" link on a site card.

## Content rules

- Numbers shown are real (site counts, views, favourites from the API) or
  not shown. Loading shows `…`.
- No em dash in interface text.
- No emoji as icons. On the dashboard they come from
  `components/dashboard/StudioIcon.jsx`, elsewhere from `components/icons.jsx`.

## What screens must share

The wordmark and logo mark, the accent and where it goes, both typefaces,
the CTA voice, the radii.

## What screens may differ on

The layout within their family, the density of a list, whether a screen
has a proof column.

## Exports

### tokens.css (light; dark in `app-surface.css`)

```css
:root[data-surface="app"] {
  --font-display: "Instrument Sans", "Inter", "Segoe UI", system-ui, sans-serif;
  --font-ui: "Inter", "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
  --studio-accent-fill: #3358d4;
  --studio-accent-fill-hover: #2c4ec0;
  --studio-accent-text: #3a5bc7;
  --studio-accent-soft: #edf2fe;
  --studio-on-fill: #ffffff;
  --studio-on-accent: #ffffff;
  --studio-shell: #fcfcfd;
  --studio-panel: #f9f9fb;
  --studio-panel-raised: #ffffff;
  --studio-control: #f0f0f3;
  --studio-border: #e8e8ec;
  --studio-border-strong: #d9d9e0;
  --studio-text: #1c2024;
  --studio-text-muted: #60646c;
  --studio-text-faint: #646872;
  --studio-radius: 7px;
  --studio-radius-lg: 9px;
  --studio-radius-2xl: 14px;
}
```
