// Turns the design schema into a readable project: one short HTML file per
// page, a shared stylesheet/runtime and schema.json. The single-file exporter
// below remains available when portability matters more than readability.
//
// This is for DISPLAY (the VS Code-style code panel) and export. It never runs
// user input: text is HTML-escaped, URLs go through sanitizeUrl, style keys are
// whitelisted by sanitizeStyles, and CSS values are stripped of `;{}<` so a
// value can't break out of its rule.
import { pageFileNameList } from './pageFiles.js'
import { sanitizeStyles, sanitizeUrl, sanitizeImageSrc } from './sanitize.js'
import { ICONS, iconSvg } from './icons.js'
import { fieldHtml } from './formField.js'
import { themeToggleAttrs, themeToggleClass, themeToggleInner, themeToggleTag } from './themeToggle.js'
import { colorModeFor, colorModeHeadTags, withColorModePage } from './colorMode.js'
import { fitsBox, nativeFit } from './boxFit.js'
import { ALERT_VARIANTS } from '../components/renderer/constants.js'
import {
  customCssBlock,
  customJsBlock,
  pageTheme,
  safeCustomCss,
  safeCustomJs,
  themeVariablesCss,
} from './theme.js'
import {
  builderInteractiveCss,
  builderInteractiveJs,
  builderInteractiveTags,
  runtimeNeeds,
  withoutUnusedRules,
  withBuilderInteractiveHtml,
} from './htmlRuntime.js'
import { htmlEmbedDocument, srcdocAttrValue, withEmbedFont } from './htmlEmbedDocument.js'
import { htmlEmbedDocumentOptions } from './htmlSnippetSizing.js'
import { googleFontLinkTag } from './googleFonts.js'
import { richHtml } from './richText.js'
import { fontFaceStyleTag } from './fontFaces.js'
import {
  absoluteChildrenHeight,
  containerHeight,
  flowCanvasHeight,
  flowGap,
  flowItemStyle,
  flowSidePad,
  phoneOverrides,
  pinnedLayoutStyle,
  stylesFor,
} from '../components/renderer/layout.js'
import { regionContentWidth, resolveRegionDock } from './regionLayout.js'
import { autoLayoutChildCss, autoLayoutContainerCss } from './autoLayout.js'
import { containerChildKey, containerDesignWidth } from './containerFit.js'
import { fixedRailInset } from './railInset.js'
import {
  navLinkLabel,
  navbarBrandAlign,
  navbarLinkGap,
  navbarLinksAlign,
  navbarPlacement,
} from './navbarLayout.js'
import { motionClassSuffix, motionCssVars, motionHeadTags, motionRevealAttr } from './motion.js'
import { pageBehaviourStyleTag, pageDirAttr, pageLanguage, pageSeoTitle, seoHeadTags } from './seoTags.js'
import { elementIdFor } from './anchors.js'
import { pageShowAttrs, showAttrs } from './pageShow.js'
import { bleedContentWidth, ownContentWidth, stretchesToViewport } from './bleedLayout.js'

// Widths at or below this get the phone layout on the published site.
export const MOBILE_BREAKPOINT = 768
const FLOW_FULL_WIDTH_TYPES = new Set(['navbar', 'section', 'region', 'divider'])
const FLOW_FIXED_HEIGHT_TYPES = new Set(['image', 'divider', 'spacer'])

function isVerticalNavbar(c) {
  return c?.type === 'navbar' && c.props?.navLayout === 'vertical'
}

// Brand / links placement inside a horizontal navbar, straight from the shared
// rules the React renderer uses — so the published bar arranges itself exactly
// like the edit canvas. Returns CSS for the row and each of its two items.
function navbarPlacementCss(c) {
  if (c?.type !== 'navbar' || (c.props?.navLayout || 'horizontal') !== 'horizontal') return null
  const placed = navbarPlacement(c.props)
  return {
    row: styleObjectBlock(placed.row),
    brand: styleObjectBlock(placed.brand),
    links: styleObjectBlock({ ...placed.links, columnGap: navbarLinkGap(c.props), rowGap: 6 }),
  }
}

function isFixedComponent(c) {
  return c?.props?.scrollBehavior === 'fixed'
}

function absoluteWrapperStyle(c, layoutKey = 'layout') {
  const l = c?.[layoutKey] || c?.layout || {}
  return {
    position: 'absolute',
    left: Math.round(l.x || 0),
    top: Math.round(l.y || 0),
    width: Math.round(l.w || 200),
    height: Math.round(l.h || 80),
  }
}

const ownLineHeight = (c) => (c?.styles?.lineHeight ? 'line-height:inherit' : '')
// The canvas draws text with every space and tab it was given; HTML keeps one
// space of several in a row and none where a line starts (the indentation of
// code), and a tab is a space to it.
const ownSpaces = (c) => (/^ |\n | {2}|\t/.test(String(c?.props?.text ?? '')) ? 'white-space:pre-wrap' : '')
const textLook = (c) => {
  const css = [ownLineHeight(c), ownSpaces(c)].filter(Boolean).join(';')
  return css ? ` style="${css}"` : ''
}

function wrapperStyle(c, viewport, canvasWidth, flowMode, layoutKey = 'layout', railInset = null) {
  // margin:0 FIRST, so any margin the layout itself wants still wins. A
  // component box is placed by left/top, and a browser's default margin on the
  // tag would slide it off that spot: <blockquote> ships `margin: 1em 40px`, so
  // a quote painted 40px right and 20px below its design position on the
  // published page while the editor — where Tailwind's preflight zeroes margins
  // — drew it exactly on the mark. The selection frame was telling the truth and
  // the export was not. Every tag is covered, not just the ones that bite today.
  let base = {
    margin: 0,
    ...(flowMode ? flowItemStyle(c, viewport, canvasWidth) : absoluteWrapperStyle(c, layoutKey)),
  }
  const fixed = isFixedComponent(c)
  if (!flowMode && stretchesToViewport(c, c?.[layoutKey] || c?.layout, canvasWidth)) {
    base = { ...base, left: 0, width: '100%' }
  } else if (!flowMode && !fixed) {
    base = { ...base, left: `calc(var(--design-offset, 0px) + ${Math.round(Number(base.left) || 0)}px)` }
  }
  // Sticky on an ABSOLUTE page: native position:sticky needs a flow position,
  // which absolute pages don't have — the element would render at the page top
  // instead of its design spot. Keep the absolute design position and let the
  // runtime stick handler (data-builder-sticky) translate it on scroll.
  if (!flowMode && c?.props?.scrollBehavior === 'sticky') {
    return { ...base, zIndex: Number(c.props?.pinZIndex) || 20 }
  }
  return pinnedLayoutStyle(c, base, railInset)
}

// Marker attributes for the runtime stick handler in builderInteractiveTags().
function stickyAttrs(c, flowMode) {
  if (flowMode || c?.props?.scrollBehavior !== 'sticky') return ''
  const edge = c.props?.pinY === 'bottom' ? ' data-builder-sticky-edge="bottom"' : ''
  return ` data-builder-sticky data-builder-sticky-offset="${Number(c.props?.pinOffsetY) || 0}"${edge}`
}

function esc(s) {
  return String(s ?? '').replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]),
  )
}

// Keep generated CSS class identifiers safe against selector/style breakout.
function cssIdent(s) {
  return String(s ?? '').replace(/[^a-zA-Z0-9_-]/g, '_')
}

function safeCssComment(s) {
  return String(s ?? '').replace(/\*\//g, '* /').replace(/<\/style/gi, '<\\/style')
}

// Preserve deliberate line breaks from textareas without allowing user HTML.
function multiline(s) {
  return esc(s).replace(/\r?\n/g, '<br>')
}

// A value is written into a stylesheet or into a style="…" attribute. A
// double quote (a font name like "Fira Sans") ended the attribute there, so
// it is written as a single quote, which CSS reads the same way.
function cssValue(v) {
  return String(v).replace(/[;{}<]/g, '').replace(/"/g, "'").trim()
}

function kebab(k) {
  return k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())
}

function styleBlock(styles) {
  const clean = sanitizeStyles(styles || {})
  return Object.entries(clean)
    .map(([k, v]) => `${kebab(k)}: ${cssValue(v)};`)
    .join(' ')
}

function cssUnit(key, value) {
  if (value === undefined || value === null) return ''
  if (typeof value === 'number') {
    // Unitless CSS properties. `order` belongs here: emitting `order: 1px` is
    // invalid, the browser drops the whole declaration, and a navbar asked to
    // put its brand after its links silently kept the original order on the
    // published page while the editor swapped them.
    return ['opacity', 'zIndex', 'fontWeight', 'lineHeight', 'order', 'flexGrow', 'flexShrink'].includes(key)
      ? String(value)
      : `${value}px`
  }
  return cssValue(value)
}

function styleObjectBlock(styles) {
  return Object.entries(styles || {})
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${kebab(k)}: ${cssUnit(k, v)};`)
    .join(' ')
}

function safeCssProp(value, fallback = '') {
  const raw = value === undefined || value === null || value === '' ? fallback : value
  const out = cssValue(raw)
  const low = out.toLowerCase()
  if (low.includes('javascript:') || low.includes('expression(') || low.includes('url(')) {
    return cssValue(fallback)
  }
  return out
}

function iconTextHtml(props = {}) {
  // Only a known icon, as in the editor (InlineIcon draws nothing for a name
  // it does not know; iconSvg would fall back to a star).
  const icon = ICONS[props.icon] ? `<span aria-hidden="true" style="display:inline-flex;line-height:0">${iconSvg(props.icon)}</span>` : ''
  return `${icon}<span>${multiline(props.text)}</span>`
}

function linkAttrs(href) {
  return /^https?:\/\//i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : ''
}

// A section's button wears the section's colours the other way round.
function sectionButtonColors(styles = {}) {
  return { color: safeCssProp(styles.color, '#1d1d1f'), bg: safeCssProp(styles.backgroundColor, '#ffffff') }
}

function sectionInnerHtml(props = {}, styles = {}) {
  const href = sanitizeUrl(props.buttonHref)
  const { color, bg } = sectionButtonColors(styles)
  return `<div class="section-inner">${
    props.eyebrow
      ? `<p style="margin:0 0 10px;font-size:.78em;font-weight:700;letter-spacing:.08em;text-transform:uppercase;opacity:.72">${multiline(props.eyebrow)}</p>`
      : ''
  }${props.heading ? `<h2 class="m0">${multiline(props.heading)}</h2>` : ''}${
    props.text ? `<p class="m0" style="margin-top:${props.heading ? '12px' : '0'};line-height:1.6;opacity:.78">${multiline(props.text)}</p>` : ''
  }${
    props.buttonText
      ? `<a href="${esc(href || '#')}"${linkAttrs(href)} style="display:inline-flex;align-items:center;justify-content:center;margin-top:20px;padding:.72em 1.2em;border-radius:.65em;background:${color};color:${bg};text-decoration:none;font-weight:700">${multiline(props.buttonText)}</a>`
      : ''
  }</div>`
}

function iconA11yAttrs(props = {}) {
  const label = String(props.label || '').trim()
  return label ? ` role="img" aria-label="${esc(label)}" title="${esc(label)}"` : ''
}

function tabsCssVars(props = {}) {
  return [
    `--builder-tab-bg:${safeCssProp(props.tabBackgroundColor, 'transparent')}`,
    `--builder-tab-color:${safeCssProp(props.tabTextColor, '#6b7280')}`,
    `--builder-tab-active-bg:${safeCssProp(props.activeTabBackgroundColor, 'transparent')}`,
    `--builder-tab-active-color:${safeCssProp(props.activeTabColor, '#1d1d1f')}`,
    `--builder-tab-active-border:${safeCssProp(props.activeTabBorderColor, '#2563eb')}`,
    `--builder-tab-radius:${safeCssProp(props.tabBorderRadius, '0')}`,
    `--builder-tab-padding:${safeCssProp(props.tabPadding, '8px 14px')}`,
    `--builder-tab-gap:${safeCssProp(props.tabGap, '4px')}`,
    `--builder-tablist-bg:${safeCssProp(props.tablistBackgroundColor, 'transparent')}`,
    `--builder-tablist-border:${safeCssProp(props.tablistBorderColor, '#e5e7eb')}`,
    `--builder-tablist-padding:${safeCssProp(props.tablistPadding, '0')}`,
    `--builder-panel-bg:${safeCssProp(props.panelBackgroundColor, 'transparent')}`,
    `--builder-panel-border:${safeCssProp(props.panelBorderColor, 'transparent')}`,
    `--builder-panel-radius:${safeCssProp(props.panelBorderRadius, '0')}`,
    `--builder-panel-padding:${safeCssProp(props.panelPadding, '0')}`,
  ].join(';')
}

// Flex/layout behaviour each component's wrapper has in the live renderer.
// The `display` baseRules gives a type. Needed to UN-hide on mobile: the desktop
// rule's `display:none` for a PC-hidden component would otherwise cascade into
// the media query and hide it on phones too — "Hide on PC" would silently mean
// "hide everywhere", which is the one thing the visibility toggles refuse to do.
function baseDisplay(type) {
  switch (type) {
    case 'navbar':
    case 'heading':
    case 'text':
    case 'section':
    case 'card':
    case 'button':
    case 'linkbutton':
    case 'input':
      return 'flex'
    case 'badge':
    case 'icon':
    case 'themeToggle':
      return 'inline-flex'
    default:
      return 'block'
  }
}

function baseRules(type) {
  switch (type) {
    case 'navbar':
      return 'display:flex; align-items:center; justify-content:center;'
    case 'heading':
    case 'text':
    case 'section':
      return 'display:flex; flex-direction:column; justify-content:center;'
    case 'card':
      return 'display:flex; flex-direction:column; justify-content:flex-start;'
    case 'button':
    case 'linkbutton':
      return 'display:flex; align-items:center; justify-content:center; gap:.45em; text-decoration:none;'
    case 'image':
      return 'display:block; object-fit:cover;'
    case 'quote':
      return 'border-left:4px solid currentColor; padding-left:18px; font-style:italic;'
    case 'badge':
      return 'display:inline-flex; align-items:center;'
    case 'icon':
      return 'display:inline-flex; align-items:center; line-height:0;'
    case 'themeToggle':
      return 'display:inline-flex; align-items:center; justify-content:center; gap:.5em; cursor:pointer;'
    case 'input':
      return 'display:flex; flex-direction:column; gap:6px; min-width:0;'
    default:
      return ''
  }
}

// Wrap an element in an <a> (display:contents keeps the layout) when it has a
// link. ANY component is linkable except anchors/interactive types — mirrors
// the live renderer's NON_WRAP_LINK_TYPES so export matches preview.
const NON_WRAP_LINK = new Set([
  'button', 'linkbutton', 'navbar', 'section', 'region', 'tabs', 'container', 'accordion', 'select', 'input', 'html', 'themeToggle',
])

// Types whose CONTENT is serialized with inline styles (see inlineNode). Their
// outer box still gets a `.c-<id>` class and its geometry from the stylesheet —
// an inline layout style here could never be overridden by the mobile media
// query, which used to freeze every embed at its desktop position and size.
// Their own `styles` ride the inner node, so the wrapper rule stays layout-only.
const INLINE_NODE_TYPES = new Set([
  'region', 'container', 'tabs', 'select', 'alert', 'accordion', 'html',
])

// The phone's rule for a node whose look is written inline, which only
// !important outranks. Empty when the block has no phone styles.
function inlinePhoneRule(c) {
  return Object.entries(phoneOverrides(c))
    .map(([k, v]) => `${kebab(k)}: ${cssValue(v)} !important;`)
    .join(' ')
}

// The hook that rule names. Only on a block that has one, so the markup of every
// other design stays as it was. A nested block of the other types has it already
// (see openTag).
function inlinePhoneHook(c) {
  return inlinePhoneRule(c) ? ` class="ci-${cssIdent(c.id)}"` : ''
}

// A navbar's phone menu and a section's button take their colours from the block,
// on a part of it written inline: its phone colours have to reach them too. `own`
// is the selector of the block's node.
function phonePartRule(c, own) {
  const over = phoneOverrides(c)
  const p = c.props || {}
  if (c.type === 'navbar' && over.backgroundColor && p.navLayout !== 'vertical' && p.mobileNavMode !== 'stack') {
    return `  ${own} > .nav-inner { --builder-nav-menu-bg: ${cssValue(over.backgroundColor)} !important; }\n`
  }
  if (c.type === 'section' && p.buttonText && (over.color || over.backgroundColor)) {
    const { color, bg } = sectionButtonColors({ ...c.styles, ...over })
    return `  ${own} > .section-inner > a { background: ${color} !important; color: ${bg} !important; }\n`
  }
  return ''
}

function linkWrap(c, html) {
  const href = !NON_WRAP_LINK.has(c.type) ? sanitizeUrl((c.props || {}).href) : ''
  if (!href) return html
  const ext = /^https?:\/\//i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : ''
  return `<a href="${esc(href)}" style="display:contents"${ext}>${html}</a>`
}

function regionChildInlineStyle(child, designWidth) {
  const layout = child.layout || {}
  const x = Math.max(0, Math.round(layout.x || 0))
  const y = Math.max(0, Math.round(layout.y || 0))
  const w = Math.max(8, Math.round(layout.w || 200))
  const h = Math.max(4, Math.round(layout.h || 80))
  const dock = resolveRegionDock(child, designWidth)
  const right = Math.max(0, designWidth - x - w)
  const offset = Math.round(x + w / 2 - designWidth / 2)
  const base = `position:absolute;top:${y}px;height:${h}px;`
  if (dock === 'right') return `${base}right:${right}px;width:${w}px;max-width:calc(100% - ${right}px);`
  if (dock === 'center') return `${base}left:calc(50% + ${offset}px);width:${w}px;max-width:100%;transform:translateX(-50%);`
  if (dock === 'stretch') return `${base}left:${x}px;right:${right}px;width:auto;`
  return `${base}left:${x}px;width:${w}px;max-width:calc(100% - ${x}px);`
}

// Render a node (and a container's whole subtree) with INLINE styles. Used so a
// container's nested children survive the classed export without recursive CSS.
// Children of a region / container / tabs. `hidden` and `hiddenMobile` are
// PER-BREAKPOINT switches — "hide on PC" must still show on a phone — so a
// child is only dropped from the document when BOTH are set. Filtering on
// `hidden` alone (what this used to do) deleted a PC-hidden child from the
// mobile layout too, while the edit canvas kept showing it: an Edit vs View
// mismatch on exactly the control that promises per-breakpoint behaviour.
function visibleChildren(c) {
  const kids = Array.isArray(c.children) ? c.children : []
  return kids.filter((ch) => !(ch.hidden && ch.hiddenMobile))
}

// Hook for the per-breakpoint display rules emitted by nestedVisibilityCss.
// Only added when the child actually has a visibility switch set, so the
// markup of every existing design is byte-identical.
function nestedClass(ch) {
  return ch.hidden || ch.hiddenMobile ? ` n-${cssIdent(ch.id)}` : ''
}

// Every nested child on a page that carries a visibility switch.
// Grows with what it shows (accordion, select, tabs, embed, container): its
// wrapper sets a least height, not a height.
function growsInParent(ch) {
  return ['accordion', 'select', 'tabs', 'html', 'container'].includes(ch.type) && !nativeFit(ch)
}

// The phone places of the blocks of every container that draws them at their
// own phone layout (nestedAbsoluteChildHtml's cc- hook), at any depth.
function containerPhoneCss(components) {
  let css = ''
  const walk = (list) => {
    for (const c of list || []) {
      if (c.type === 'container' && containerChildKey(c, 'mobile') === 'mobileLayout') {
        for (const ch of c.children || []) {
          if (ch.hiddenMobile || !ch.mobileLayout) continue
          const l = ch.mobileLayout
          const tall = `${growsInParent(ch) ? 'min-height' : 'height'}:${Math.round(l.h || 80)}px !important`
          css += `  .cc-${cssIdent(ch.id)} { left:${Math.round(l.x || 0)}px !important; top:${Math.round(l.y || 0)}px !important; width:${Math.round(l.w || 200)}px !important; ${tall}; }\n`
          // An embed's frame is written at its desktop height; it takes the
          // phone box's, as a top-level one does.
          if (ch.type === 'html') css += `  .cc-${cssIdent(ch.id)} > iframe { --pwb-embed-height:${Math.round(l.h || 80)}px; }\n`
        }
      }
      walk(c.children)
    }
  }
  walk(components)
  return css
}

// A page laid out in flow draws every container from its desktop design,
// scaled (containerChildKey): its containers' phone layouts are not written.
function withoutFlowPhoneLayouts(page) {
  if (!page?.flowMode) return page
  const strip = (list) => (list || []).map((c) => {
    if (!Array.isArray(c?.children)) return c
    const props = c.type === 'container' && c.props?.phoneLayout ? { ...c.props, phoneLayout: false } : c.props
    return { ...c, props, children: strip(c.children) }
  })
  return { ...page, components: strip(page.components) }
}

function nestedWithVisibility(components) {
  const out = []
  const walk = (arr) => {
    for (const c of arr || []) {
      for (const ch of c.children || []) {
        if (ch.hidden || ch.hiddenMobile) out.push(ch)
      }
      walk(c.children)
    }
  }
  walk(components)
  return out
}

// Every node on a page with its look written inline: a top-level block of these
// types, and everything nested at any depth.
function inlineNodesOf(components) {
  const out = []
  const walk = (kids) => {
    for (const ch of kids) {
      out.push(ch)
      walk(visibleChildren(ch))
    }
  }
  for (const c of components || []) {
    if (INLINE_NODE_TYPES.has(c.type)) out.push(c)
    walk(visibleChildren(c))
  }
  return out
}

// `classedChildren` says a stylesheet already carries this region's per-child
// geometry (see regionChildCss), so the inline copy is dropped and the mobile
// `phone`: the container draws its blocks at their own phone layout there,
// by the rule containerPhoneCss writes for this hook.
function nestedAbsoluteChildHtml(ch, phone = false) {
  const l = ch.layout || {}
  // Interactive types (accordion/select/tabs) and nested containers need
  // to grow when used — forcing height:100% would clip the open state or
  // pinch nested content. Static types still fill the wrapper exactly.
  // A block that fits its box keeps that box, like on the canvas.
  const grows = growsInParent(ch)
  const filled = grows
    ? { ...ch, styles: { ...(ch.styles || {}), width: '100%' } }
    : { ...ch, styles: { ...(ch.styles || {}), width: '100%', height: '100%' } }
  const wrapH = grows ? '' : `;height:${Math.round(l.h || 80)}px`
  const wrapMinH = grows ? `;min-height:${Math.round(l.h || 80)}px` : ''
  const motionVars = styleObjectBlock(motionCssVars(ch.props))
  const motionStyle = motionVars ? `;${motionVars}` : ''
  // nestedClass: the hook its "hide on PC / on mobile" rule names.
  return `<div id="${esc(elementIdFor(ch))}" class="${`${nestedClass(ch)}${phone ? ` cc-${cssIdent(ch.id)}` : ''}${motionClassSuffix(ch.props)}`.trim()}" style="position:absolute;left:${Math.round(l.x || 0)}px;top:${Math.round(l.y || 0)}px;width:${Math.round(l.w || 200)}px${wrapH}${wrapMinH}${motionStyle}"${motionRevealAttr(ch.props)}${showAttrs(ch.props)}>${linkWrap(filled, boxedNode(filled))}</div>`
}

// media query can reposition the children. Only top-level regions get those
// rules; a region nested inside a container keeps the inline fallback.
function inlineNode(c, classedChildren = false, { fit = false } = {}) {
  const p = c.props || {}
  const styleStr = styleBlock(c.styles)
  const hook = inlinePhoneHook(c)
  if (c.type === 'region') {
    const kids = visibleChildren(c)
    const designW = regionContentWidth(c)
    const inner = kids.map((ch) => {
      const filled = { ...ch, styles: { ...(ch.styles || {}), width: '100%', height: '100%' } }
      const motionVars = styleObjectBlock(motionCssVars(ch.props))
      const baseStyle = classedChildren ? '' : regionChildInlineStyle(ch, designW)
      const combinedStyle = [baseStyle, motionVars].filter(Boolean).join(';')
      const geometry = combinedStyle ? ` style="${combinedStyle}"` : ''
      return `<div id="${esc(elementIdFor(ch))}" class="region-child region-${cssIdent(c.id)}-${cssIdent(ch.id)}${nestedClass(ch)}${motionClassSuffix(ch.props)}"${geometry}${motionRevealAttr(ch.props)}${showAttrs(ch.props)}>${linkWrap(filled, boxedNode(filled))}</div>`
    }).join('')
    return `<section${hook} style="position:relative;width:100%;height:100%;overflow:hidden;${styleStr}"><div class="region-inner" style="position:relative;width:100%;max-width:${designW}px;height:100%;margin:0 auto;overflow:hidden">${inner}</div></section>`
  }
  if (c.type === 'container') {
    const kids = visibleChildren(c)
    // Auto-layout: children flow (flex/grid) and reflow on any screen.
    const autoCss = autoLayoutContainerCss(c.props)
    if (autoCss) {
      const inner = kids
        .map((ch) => {
          const grows = growsInParent(ch)
          const filled = grows
            ? { ...ch, styles: { ...(ch.styles || {}), width: '100%' } }
            : { ...ch, styles: { ...(ch.styles || {}), width: '100%', height: '100%' } }
          const motionVars = styleObjectBlock(motionCssVars(ch.props))
          const childCss = [autoLayoutChildCss(ch, c.props), motionVars].filter(Boolean).join(';')
          return `<div id="${esc(elementIdFor(ch))}" class="${`${nestedClass(ch)}${motionClassSuffix(ch.props)}`.trim()}" style="${childCss}"${motionRevealAttr(ch.props)}${showAttrs(ch.props)}>${linkWrap(filled, inlineNode(filled))}</div>`
        })
        .join('')
      return `<div${hook} style="${styleStr};${autoCss}">${inner}</div>`
    }
    const h = containerHeight(c, kids)
    // On the phone its blocks stand at their own phone layout, when they all
    // have one (containerChildKey); the fit script takes the phone's design
    // size from the -mobile attributes there.
    const phone = containerChildKey(c, 'mobile') === 'mobileLayout'
    const inner = kids.map((ch) => nestedAbsoluteChildHtml(ch, phone)).join('')
    if (!kids.length) return `<div${hook} style="display:block;position:relative;min-height:${h}px;${styleStr}"></div>`
    const designW = containerDesignWidth(c)
    const scale = Math.min(1, Math.max(1, Number(c.layout?.w) || designW) / designW)
    const phoneAttrs = phone
      ? ` data-pwb-container-width-mobile="${containerDesignWidth(c, 'mobileLayout')}" data-pwb-container-height-mobile="${containerHeight(c, kids, 'mobileLayout')}"`
      : ''
    return `<div${hook} data-pwb-container-width="${designW}" data-pwb-container-height="${h}"${phoneAttrs} style="display:block;position:relative;min-height:${h * scale}px;${styleStr}"><div data-pwb-container-root style="position:absolute;left:0;top:0;width:${designW}px;height:${h}px;transform-origin:0 0${scale === 1 ? '' : `;transform:scale(${scale})`}">${inner}</div></div>`
  }
  if (c.type === 'tabs') {
    const tabs = (Array.isArray(p.tabs) ? p.tabs : []).filter((t) => t && t.id)
    const safeTabs = tabs.length ? tabs : [{ id: 't1', label: 'Tab' }]
    const activeId = safeTabs.some((t) => t.id === p.activeId) ? p.activeId : safeTabs[0].id
    const designW = Math.max(1, Math.round(c.layout?.w || 600))
    const kids = visibleChildren(c)
    const strip = safeTabs
      .map(
        (t) =>
          `<button type="button" role="tab" data-builder-tab="${esc(t.id)}" aria-selected="${
            t.id === activeId ? 'true' : 'false'
          }">${multiline(t.label || 'Tab')}</button>`,
      )
      .join('')
    const panels = safeTabs
      .map((t) => {
        const panelKids = kids.filter((ch) => (ch.tabId || ch.props?.tabId || safeTabs[0].id) === t.id)
        const panelH = absoluteChildrenHeight(panelKids, 120)
        const inner = panelKids.map((ch) => nestedAbsoluteChildHtml(ch)).join('')
        const hidden = t.id === activeId ? '' : ' hidden'
        if (!panelKids.length) return `<div role="tabpanel" data-builder-panel="${esc(t.id)}"${hidden} style="display:block;position:relative;min-height:${panelH}px"></div>`
        return `<div role="tabpanel" data-builder-panel="${esc(t.id)}" data-pwb-container-width="${designW}" data-pwb-container-height="${panelH}"${hidden} style="display:block;position:relative;min-height:${panelH}px"><div data-pwb-container-root style="position:absolute;left:0;top:0;width:${designW}px;height:${panelH}px;transform-origin:0 0">${inner}</div></div>`
      })
      .join('')
    return `<div${hook} data-builder-tabs="${esc(c.id)}" style="display:flex;flex-direction:column;${tabsCssVars(p)};${styleStr}"><div role="tablist">${strip}</div>${panels}</div>`
  }
  if (c.type === 'select') {
    return `<div${hook} style="display:flex;flex-direction:column;min-width:0;${styleStr}">${fieldHtml('select', p, c.id)}</div>`
  }
  if (c.type === 'alert') {
    const v = ALERT_VARIANTS[p.variant] || ALERT_VARIANTS.info
    return `<div${hook} style="display:flex;align-items:center;gap:10px;padding:12px 16px;border-radius:10px;border:1px solid ${v.border};background:${v.bg};color:${v.color};${styleStr}">${iconSvg(p.icon || 'check')}<span>${multiline(p.text)}</span></div>`
  }
  if (c.type === 'accordion') {
    const bodyColor = c.styles?.color || phoneOverrides(c).color ? 'inherit' : '#4b5563'
    return `<details${hook} style="border:1px solid #e5e7eb;border-radius:10px;padding:2px 16px;${styleStr}"><summary style="cursor:pointer;font-weight:600;padding:12px 0">${multiline(p.title)}</summary><div style="padding-bottom:14px;color:${bodyColor}">${multiline(p.text)}</div></details>`
  }
  if (c.type === 'html') {
    const code = typeof p.code === 'string' ? p.code : ''
    const doc = htmlEmbedDocument(code, htmlEmbedDocumentOptions(c, 1, { fit: fit && fitsBox(c) }))
    const h = Math.max(40, Math.round(c.layout?.h || 240))
    // withBuilderInteractiveHtml layers on the anchor-interceptor so `<a href="#">`
    // inside the user's snippet scrolls instead of navigating the sandboxed
    // iframe to `about:srcdoc#` (which whites it out without allow-same-origin).
    const safe = srcdocAttrValue(withBuilderInteractiveHtml(doc))
    // Keep the desktop height as a fallback, but let the responsive stylesheet
    // supply the active breakpoint's height through a custom property. A
    // literal inline `height` outranks the mobile media rule; a `var()` does
    // not freeze the desktop value and needs no `!important`.
    // A block taken from the community library says where it came from, so a
    // moderator's takedown can remove it from the published page too
    // (backend shared_marks.py), not only from the draft.
    const shared = Number.isInteger(p._sharedFrom) && p._sharedFrom > 0 ? ` data-pwb-shared-from="${p._sharedFrom}"` : ''
    return `<iframe${hook}${shared} srcdoc="${safe}" scrolling="no" sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals" style="display:block;width:100%;border:0;background:transparent;${styleStr};overflow:hidden;height:var(--pwb-embed-height,${h}px)"></iframe>`
  }
  const tag = tagFor(c.type, p)
  const base = baseRules(c.type)
  if (tag === 'img') {
    const src = sanitizeImageSrc(p.src)
    const phone = hook ? `ci-${cssIdent(c.id)} ` : ''
    const onBase = p._otherSrc ? ` class="${phone}pwb-on-${esc(p._baseMode)}"` : hook
    const other = p._otherSrc
      ? `<img class="${phone}pwb-on-${esc(p._otherMode)}" src="${esc(sanitizeImageSrc(p._otherSrc))}" alt="${esc(p.alt)}" loading="lazy" style="${base} ${styleStr} max-width:100%;" />`
      : ''
    return `<img${onBase} src="${esc(src)}" alt="${esc(p.alt)}" style="${base} ${styleStr} max-width:100%;" />${other}`
  }
  // Through openTag, so a nested button keeps its link and the theme switch
  // its button attributes, exactly as at the top level.
  return `${openTag(c, ` style="${base} ${styleStr}"`, true)}${innerHtml(c)}</${tag}>`
}

function tagFor(type, props) {
  if (type === 'button' || type === 'linkbutton') return 'a'
  if (type === 'image') return 'img'
  if (type === 'navbar') return 'nav'
  if (type === 'section') return 'section'
  if (type === 'region') return 'section'
  if (type === 'quote') return 'blockquote'
  if (type === 'badge' || type === 'icon') return 'span'
  if (type === 'themeToggle') return themeToggleTag(props)
  return 'div'
}

function innerHtml(c) {
  const p = c.props || {}
  switch (c.type) {
    case 'navbar': {
      const links = Array.isArray(p.links) ? p.links : []
      const layout = ['vertical', 'centered', 'twoRow'].includes(p.navLayout) ? p.navLayout : 'horizontal'
      const items = links
        .map((l) => {
          const href = sanitizeUrl(l.href)
          const ext = /^https?:\/\//i.test(href)
            ? ' target="_blank" rel="noopener noreferrer"'
            : ''
          return `<a href="${esc(href || '#')}"${ext}>${esc(navLinkLabel(l.label))}</a>`
        })
        .join('\n        ')
      const mobileMode = p.mobileNavMode === 'stack' ? 'stack' : 'menu'
      const menuBackground = cssValue(c.styles?.backgroundColor || '#1d1d1f')
      const brandAlign = navbarBrandAlign(p) === 'center' ? 'center' : navbarBrandAlign(p) === 'right' ? 'flex-end' : 'flex-start'
      const linksAlign = navbarLinksAlign(p) === 'center' ? 'center' : navbarLinksAlign(p) === 'right' ? 'flex-end' : 'flex-start'
      return `<div class="nav-inner nav-${layout} nav-mobile-${mobileMode}" data-builder-mobile-nav style="--builder-nav-menu-bg:${menuBackground};--builder-mobile-brand-align:${brandAlign};--builder-mobile-links-align:${linksAlign}">\n        <span class="brand">${multiline(p.brand)}</span>\n        <button type="button" class="mobile-nav-toggle" data-builder-mobile-nav-toggle aria-label="Open navigation menu" aria-expanded="false">☰</button>\n        <div class="links">\n          ${items}\n        </div>\n      </div>`
    }
    // .m0 fixes the line height. A block that sets its own keeps it: the
    // canvas draws a text block with the line height it was given, and the
    // published page drew every one of them at 1.15.
    case 'heading': {
      const lvl = ['h1', 'h2', 'h3'].includes(p.level) ? p.level : 'h2'
      return `<${lvl} class="m0"${textLook(c)}>${richHtml(p) || multiline(p.text)}</${lvl}>`
    }
    case 'text':
      return `<p class="m0"${textLook(c)}>${richHtml(p) || multiline(p.text)}</p>`
    case 'button':
    case 'linkbutton':
      return iconTextHtml(p)
    case 'section':
      return sectionInnerHtml(p, c.styles || {})
    case 'card':
      return `${p.title ? `<h3 class="card-title">${multiline(p.title)}</h3>` : ''}${
        p.text ? `\n      <p class="m0">${multiline(p.text)}</p>` : ''
      }`
    case 'list': {
      const items = String(p.text || '').split('\n').map((s) => s.trim()).filter(Boolean)
      const tag = p.ordered ? 'ol' : 'ul'
      return `<${tag} style="margin:0;padding-left:1.4em">${items
        .map((it) => `<li style="margin-bottom:6px">${esc(it)}</li>`)
        .join('')}</${tag}>`
    }
    case 'quote':
      return `<p class="m0">${multiline(p.text)}</p>${
        p.author
          ? `<footer style="margin-top:8px;font-style:normal;font-size:.85em;opacity:.7">— ${multiline(p.author)}</footer>`
          : ''
      }`
    case 'badge':
      return multiline(p.text)
    case 'icon':
      return iconSvg(p.name)
    case 'themeToggle':
      return themeToggleInner(p)
    case 'input':
      return fieldHtml('input', p, c.id)
    default:
      return ''
  }
}

function openTag(c, extraAttrs = '', inner = false) {
  const tag = tagFor(c.type, c.props)
  // Motion: hover classes ride the class attribute, the reveal type rides a data
  // attribute the injected observer watches. Both come from the single motion
  // source, so the published bar animates exactly as the editor's Motion panel
  // promised. A fitted block's inner node (see fitShell) leaves both, and the
  // id, to the box around it.
  const safeId = cssIdent(c.id)
  const cls = inner ? `ci-${safeId}` : `c-${safeId}${motionClassSuffix(c.props)}`
  // id lets in-page links (#anchor, else #componentId) scroll to this component.
  const sharedAttrs = inner ? extraAttrs : `${motionRevealAttr(c.props)}${extraAttrs}`
  const idAttr = inner ? extraAttrs : ` id="${esc(elementIdFor(c))}"${sharedAttrs}`
  if (tag === 'a') {
    const href = sanitizeUrl((c.props || {}).href)
    const ext = /^https?:\/\//i.test(href)
      ? ' target="_blank" rel="noopener noreferrer"'
      : ''
    return `<a${idAttr} class="${cls}" href="${esc(href || '#')}"${ext}>`
  }
  if (tag === 'img') {
    const p = c.props || {}
    const src = sanitizeImageSrc(p.src)
    if (!p._otherSrc) return `<img${idAttr} class="${cls}" src="${esc(src)}" alt="${esc(p.alt)}" />`
    return `<img${idAttr} class="${cls} pwb-on-${esc(p._baseMode)}" src="${esc(src)}" alt="${esc(p.alt)}" />`
      + `<img${sharedAttrs} class="${cls} pwb-on-${esc(p._otherMode)}" src="${esc(sanitizeImageSrc(p._otherSrc))}" alt="${esc(p.alt)}" loading="lazy" />`
  }
  if (c.type === 'icon') {
    return `<${tag}${idAttr} class="${cls}"${iconA11yAttrs(c.props || {})}>`
  }
  if (c.type === 'themeToggle') {
    return `<${tag}${idAttr} class="${cls} ${themeToggleClass(c.props)}"${themeToggleAttrs(c.props || {})}>`
  }
  return `<${tag}${idAttr} class="${cls}">`
}

// A native block that fits its box (utils/boxFit.js): the runtime zooms the
// root to the box. Before it runs (or without scripts) the block simply fills
// the box, as it always did.
function fitShell(fit, inner) {
  return `<div data-pwb-fit="${fit.mode}"${fit.fill ? ' data-pwb-fit-fill' : ''} style="position:relative;width:100%;height:100%;overflow:hidden"><div data-pwb-fit-root style="position:absolute;left:0;top:0;width:100%;height:100%;transform-origin:0 0">${inner}</div></div>`
}

// A child in a box of its own size (a section, a free container, a tab
// panel): a block sized by hand fits it, as on the canvas.
function boxedNode(c) {
  const fit = nativeFit(c)
  return fit ? fitShell(fit, inlineNode(c)) : inlineNode(c, false, { fit: true })
}

// A top-level block fits its box on a free page, never in flow.
function pageFit(c, page) {
  return page?.flowMode ? null : nativeFit(c)
}

function pageHtml(
  page,
  fileTitle,
  cssHref = 'styles.css',
  customJs = '',
  theme = null,
  { externalRuntime = false, colorMode = null, fontFaces = '' } = {},
) {
  const body = pageBody(page, { font: theme?.fontFamily })
  const source = `${body}${customJsBlock(customJs)}${colorMode ? PALETTE_ON_PAGE : ''}`
  const runtimeHead = externalRuntime
    ? ''
    : (runtimeNeeds(source).motion ? motionHeadTags() : '')
  const customStyleLink = externalRuntime ? '\n    <link rel="stylesheet" href="custom.css" />' : ''
  const runtimeBody = externalRuntime
    ? '<script src="runtime.js"></script>\n    <script src="custom.js"></script>'
    : `${builderInteractiveTags(source)}\n    ${customJsBlock(customJs)}`
  return `<!DOCTYPE html>
<html lang="${pageLanguage(page)}"${pageDirAttr(page)}>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(pageSeoTitle(page, fileTitle))}</title>
    ${seoHeadTags(page, fileTitle)}${pageBehaviourStyleTag(page)}
    <link rel="stylesheet" href="${cssHref}" />${customStyleLink}
    ${googleFontLinkTag(theme, page?.fonts)}${fontFaceStyleTag({ fontFaces }, page)}
    ${runtimeHead}${colorMode ? `\n    ${colorModeHeadTags(colorMode)}` : ''}
  </head>
  <body>
    <div class="page p-${cssIdent(page.id)}"${pageShowAttrs(page)}>
${body}
    </div>
    ${runtimeBody}
  </body>
</html>`
}

// `font` is the page's theme font: HTML embeds are documents of their own and
// start in it (see withEmbedFont).
function pageBody(page, { fixed = 'all', font = '' } = {}) {
  return withEmbedFont(font, () => pageBodyHtml(page, fixed))
}

function pageBodyHtml(page, fixed) {
  const comps = Array.isArray(page.components) ? page.components : []
  return comps
    .filter((c) => {
      const isFixed = isFixedComponent(c)
      if (fixed === 'only') return isFixed
      if (fixed === 'exclude') return !isFixed
      return true
    })
    .map((c) => {
      const sticky = stickyAttrs(c, page.flowMode)
      if (INLINE_NODE_TYPES.has(c.type)) {
        // Wrap inlineNode types in an outer that mirrors the React Renderer
        // layout: flow mode → flowItemStyle (flex); non-flow → absolute. Without
        // this, top-level container/tabs floated at intrinsic size and the
        // iframe preview looked broken next to the non-Custom-JS path. The box
        // is positioned by its `.c-<id>` rule, exactly like every other type, so
        // the mobile breakpoint can move and resize it.
        const fit = pageFit(c, page)
        const node = fit
          ? fitShell(fit, inlineNode(c))
          : inlineNode(c, c.type === 'region', { fit: !page.flowMode })
        return `      <div id="${esc(elementIdFor(c))}" class="c-${cssIdent(c.id)}${motionClassSuffix(c.props)}"${motionRevealAttr(c.props)}${sticky}${showAttrs(c.props)}>${linkWrap(c, node)}</div>`
      }
      const tag = tagFor(c.type, c.props)
      const fit = pageFit(c, page)
      if (fit) {
        const node = `${openTag(c, '', true)}${innerHtml(c)}</${tag}>`
        return `      <div id="${esc(elementIdFor(c))}" class="c-${cssIdent(c.id)}${motionClassSuffix(c.props)}"${motionRevealAttr(c.props)}${sticky}${showAttrs(c.props)}>${linkWrap(c, fitShell(fit, node))}</div>`
      }
      const el =
        tag === 'img'
          ? openTag(c, sticky + showAttrs(c.props))
          : `${openTag(c, sticky + showAttrs(c.props))}${innerHtml(c) ? `\n        ${innerHtml(c)}\n      ` : ''}</${tag}>`
      return `      ${linkWrap(c, el)}`
    })
    .join('\n')
}

function pageMinHeight(comps, key, fallback) {
  const mobile = key === 'mobileLayout'
  const bottom = (comps || []).reduce((max, c) => {
    if (isFixedComponent(c)) return max
    if (mobile ? c.hiddenMobile : c.hidden) return max
    const l = (mobile ? c.mobileLayout || c.layout : c.layout) || {}
    return Math.max(max, (l.y || 0) + (l.h || 0))
  }, 0)
  return Math.max(fallback, bottom + 40)
}

export function schemaToCss(schema, options = {}) {
  const pages = schema?.pages || []
  let css = `/* Auto-generated from your design - read-only. */
${themeVariablesCss(schema?.theme)}
* { box-sizing: border-box; }
body { margin: 0; font-family: var(--site-font, system-ui, 'Segoe UI', Roboto, sans-serif); color: var(--site-text, #1d1d1f); background: var(--site-bg, #ffffff); }
.page { position: relative; margin: 0 auto; }
.brand { font-weight: bold; font-size: 18px; }
.nav-inner { display: flex; width: 100%; margin-left: auto; margin-right: auto; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.mobile-nav-toggle { display: none; appearance: none; width: 36px; height: 36px; flex: 0 0 auto; align-items: center; justify-content: center; border: 1px solid currentColor; border-radius: 8px; background: transparent; color: inherit; font: inherit; font-size: 20px; line-height: 1; cursor: pointer; }
.links { display: flex; gap: 20px; row-gap: 6px; flex-wrap: wrap; }
.links a { color: inherit; text-decoration: none; }
.nav-vertical { height: 100%; flex-direction: column; align-items: flex-start; justify-content: flex-start; gap: 14px; }
.nav-vertical .links { width: 100%; flex-direction: column; align-items: stretch; gap: 6px; }
.nav-vertical .links a { display: block; width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 8px; }
.nav-centered { flex-direction: column; justify-content: flex-start; text-align: center; gap: 10px; }
.nav-centered .links { justify-content: center; }
.nav-twoRow { flex-direction: column; align-items: flex-start; justify-content: flex-start; gap: 10px; }
.nav-twoRow .links { width: 100%; }
.section-inner { width: 100%; margin-left: auto; margin-right: auto; }
.region-inner { width: 100%; margin-left: auto; margin-right: auto; }
.m0 { margin: 0; font-size: inherit; font-weight: inherit; font-family: inherit; letter-spacing: inherit; line-height: 1.15; overflow-wrap: break-word; word-break: break-word; }
.card-title { margin: 0 0 8px; font-size: 20px; font-weight: 600; }
`
  // Desktop
  for (const page of pages) {
    const comps = page.components || []
    const w = page.canvasWidth || 1000
    const pid = cssIdent(page.id)
    // A fixed side rail insets any fixed full-width top bar, so the bar's brand
    // never disappears under the rail (and lands identically at every width).
    const railInset = page.flowMode ? null : fixedRailInset(comps)
    css += `\n/* ===== ${safeCssComment(page.name)} (desktop) ===== */\n`
    if (page.flowMode) {
      css += `.p-${pid} { width: 100%; min-height: ${flowCanvasHeight(comps, 'pc', w)}px; background: ${cssValue(page.background || '#ffffff')}; display:flex; flex-direction:row; flex-wrap:wrap; align-items:stretch; align-content:flex-start; justify-content:flex-start; gap:${flowGap('pc')}px; padding:0 ${flowSidePad('pc')}px; box-sizing:border-box; }\n`
    } else {
      css += `.p-${pid} { --design-offset:max(0px, calc((100% - ${w}px) / 2)); width: ${w}px; min-height: ${pageMinHeight(comps, 'layout', 600)}px; background: ${cssValue(page.background || '#ffffff')}; }\n`
    }
    for (const c of comps) {
      const cid = cssIdent(c.id)
      const hide = c.hidden ? ' display:none;' : ''
      const placed = navbarPlacementCss(c)
      // inlineNode types paint their own look on the inner node; repeating it on
      // the wrapper would apply padding and borders twice.
      const fitted = !INLINE_NODE_TYPES.has(c.type) && !!pageFit(c, page)
      const own = INLINE_NODE_TYPES.has(c.type) || fitted ? '' : `${baseRules(c.type)} ${styleBlock(c.styles)}`
      if (fitted) css += `.ci-${cid} { ${baseRules(c.type)} ${styleBlock(c.styles)} width:100%; height:100%; box-sizing:border-box; }\n`
      // Reveal speed/delay ride the component's own rule as CSS variables the
      // motion stylesheet reads.
      const motionVars = styleObjectBlock(motionCssVars(c.props))
      const motion = motionVars ? ` ${motionVars}` : ''
      if (page.flowMode) {
        const fixed = FLOW_FIXED_HEIGHT_TYPES.has(c.type)
        css += `.c-${cid} { ${styleObjectBlock(wrapperStyle(c, 'pc', w, true))} overflow:${fixed ? 'hidden' : 'visible'}; ${own}${motion}${hide} }\n`
        if (FLOW_FULL_WIDTH_TYPES.has(c.type) && !isVerticalNavbar(c)) {
          css += `.c-${cid} > .nav-inner, .c-${cid} > .section-inner { max-width:${ownContentWidth(c) || Math.round(c.layout?.w || w)}px; }\n`
        }
        if (placed) {
          if (placed.row) css += `.c-${cid} > .nav-inner { ${placed.row} }\n`
          if (placed.brand) css += `.c-${cid} > .nav-inner > .brand { ${placed.brand} }\n`
          if (placed.links) css += `.c-${cid} > .nav-inner > .links { ${placed.links} }\n`
        }
      } else {
        css += `.c-${cid} { ${styleObjectBlock(wrapperStyle(c, 'pc', w, false, 'layout', railInset))} ${own}${motion}${hide} }\n`
        // A bar or band that reaches the screen edges keeps its content on the
        // design column (utils/bleedLayout.js); a boxed bar keeps its own width.
        const bleeds = stretchesToViewport(c, c.layout, w)
        if (c.type === 'navbar' && !isVerticalNavbar(c)) {
          const row = bleeds ? bleedContentWidth(c, c.styles, w) : ownContentWidth(c) || Math.round(c.layout?.w || w)
          css += `.c-${cid} > .nav-inner { max-width:${row}px; }\n`
        } else if (c.type === 'section' && bleeds) {
          css += `.c-${cid} > .section-inner { max-width:${bleedContentWidth(c, c.styles, w)}px; }\n`
        }
        if (placed) {
          if (placed.row) css += `.c-${cid} > .nav-inner { ${placed.row} }\n`
          if (placed.brand) css += `.c-${cid} > .nav-inner > .brand { ${placed.brand} }\n`
          if (placed.links) css += `.c-${cid} > .nav-inner > .links { ${placed.links} }\n`
        }
      }
      // Desktop geometry for a section's free-placed children, so the mobile
      // block below (which reflows them into the phone's width) has something to
      // override. Inline styles here could not be overridden at all.
      if (c.type === 'region') {
        const designW = regionContentWidth(c)
        for (const child of c.children || []) {
          css += `.region-${cid}-${cssIdent(child.id)} { ${regionChildInlineStyle(child, designW)} }\n`
        }
      }
    }
  }
  // Nested children hidden on PC. A min-width block (rather than a base rule
  // the mobile block would then have to undo) means we never have to guess
  // what display value to restore on a flex / grid / absolute wrapper.
  const pcHidden = pages
    .flatMap((page) => nestedWithVisibility(page.components || []))
    .filter((ch) => ch.hidden)
  if (pcHidden.length) {
    css += `
@media (min-width: ${MOBILE_BREAKPOINT + 1}px) {
`
    for (const ch of pcHidden) css += `  .n-${cssIdent(ch.id)} { display:none; }
`
    css += `}
`
  }
  // Mobile
  css += `\n@media (max-width: ${MOBILE_BREAKPOINT}px) {\n`
  for (const page of pages) {
    const comps = page.components || []
    const mw = page.mobileWidth || 390
    const pid = cssIdent(page.id)
    if (page.flowMode) {
      css += `  .p-${pid} { width: 100%; min-height: ${flowCanvasHeight(comps, 'mobile', mw)}px; background: ${cssValue(page.backgroundMobile || page.background || '#ffffff')}; gap:${flowGap('mobile')}px; padding:0 ${flowSidePad('mobile')}px; }\n`
    } else {
      css += `  .p-${pid} { --design-offset:max(0px, calc((100% - ${mw}px) / 2)); width: ${mw}px; min-height: ${pageMinHeight(comps, 'mobileLayout', 400)}px; background: ${cssValue(page.backgroundMobile || page.background || '#ffffff')}; }\n`
    }
    for (const c of comps) {
      const cid = cssIdent(c.id)
      const fitted = !INLINE_NODE_TYPES.has(c.type) && !!pageFit(c, page)
      const hide = c.hiddenMobile
        ? ' display:none;'
        : c.hidden
          ? ` display:${fitted ? 'block' : baseDisplay(c.type)};`
          : ''
      // Per-breakpoint style overrides (stylesMobile) ride the same media
      // block — the cascade merges them over the desktop rule above. Skipped for
      // inlineNode types for the same reason their desktop `styles` are: the
      // look lives on the inner node, not on this wrapper (see inlinePhoneRule).
      const mobileStyles =
        c.stylesMobile && !INLINE_NODE_TYPES.has(c.type) && !fitted ? ` ${styleBlock(c.stylesMobile)}` : ''
      if (fitted && c.stylesMobile) css += `  .ci-${cid} { ${styleBlock(c.stylesMobile)} }\n`
      css += phonePartRule(c, fitted ? `.ci-${cid}` : `.c-${cid}`)
      if (page.flowMode) {
        const fixed = FLOW_FIXED_HEIGHT_TYPES.has(c.type)
        css += `  .c-${cid} { ${styleObjectBlock(wrapperStyle(c, 'mobile', mw, true))} overflow:${fixed ? 'hidden' : 'visible'};${mobileStyles}${hide} }\n`
      } else {
        css += `  .c-${cid} { ${styleObjectBlock(wrapperStyle(c, 'mobile', mw, false, 'mobileLayout'))}${mobileStyles}${hide} }\n`
        // The phone design is centred on a wider phone or tablet the same way:
        // a stretched bar or band keeps its content on the phone column.
        if ((c.type === 'navbar' && !isVerticalNavbar(c)) || c.type === 'section') {
          if (stretchesToViewport(c, c.mobileLayout || c.layout, mw)) {
            const inner = c.type === 'navbar' ? 'nav-inner' : 'section-inner'
            css += `  .c-${cid} > .${inner} { max-width:${bleedContentWidth(c, stylesFor(c, 'mobile'), mw)}px; }\n`
          }
        }
        // An embed's iframe is written with the desktop height baked in (flow
        // pages have no fixed box to fill, so it can't just be 100%). On an
        // absolute page the phone box has its own height — resize the iframe to
        // match, or the embed keeps its PC height inside a taller mobile frame.
        if (c.type === 'html') {
          const mh = Math.max(40, Math.round((c.mobileLayout || c.layout || {}).h || 240))
          css += `  .c-${cid} > iframe { --pwb-embed-height:${mh}px; }\n`
        }
      }
      if (c.type === 'region') {
        for (const child of c.children || []) {
          const layout = child.mobileLayout || child.layout || {}
          const rawX = Math.max(0, Math.round(layout.x || 0))
          const childWidth = Math.min(Math.max(8, Math.round(layout.w || 200)), mw)
          const childX = Math.max(0, Math.min(rawX, mw - childWidth))
          css += `  .region-${cid}-${cssIdent(child.id)} { left:${childX}px;right:auto;top:${Math.max(0, Math.round(layout.y || 0))}px;width:${childWidth}px;height:${Math.max(4, Math.round(layout.h || 80))}px;max-width:100%;transform:none;${child.hiddenMobile ? 'display:none;' : ''} }\n`
        }
      }
    }
  }
  for (const page of pages) {
    if (!page.flowMode) css += containerPhoneCss(page.components || [])
    for (const ch of nestedWithVisibility(page.components || [])) {
      if (ch.hiddenMobile) css += `  .n-${cssIdent(ch.id)} { display:none; }
`
    }
    for (const c of inlineNodesOf(page.components)) {
      const rule = inlinePhoneRule(c)
      if (rule) css += `  .ci-${cssIdent(c.id)} { ${rule} }\n`
      css += phonePartRule(c, `.ci-${cssIdent(c.id)}`)
    }
  }
  css += `  :is(.page, .export-fixed) .nav-inner:not(.nav-vertical):not(.nav-mobile-stack) { position:relative; flex-direction:row; align-items:center; justify-content:space-between; gap:10px; flex-wrap:nowrap; }\n`
  css += `  :is(.page, .export-fixed) .nav-inner:not(.nav-vertical):not(.nav-mobile-stack) > .brand { position:static; left:auto; transform:none; order:0; margin-left:0; }\n`
  css += `  :is(.page, .export-fixed) .nav-inner:not(.nav-vertical):not(.nav-mobile-stack) .mobile-nav-toggle { display:inline-flex; }\n`
  css += `  :is(.page, .export-fixed) .nav-inner:not(.nav-vertical):not(.nav-mobile-stack) .links { display:none; position:absolute; z-index:100; top:calc(100% + 8px); left:0; right:0; transform:none; order:0; margin-left:0; width:100%; flex-direction:column; align-items:stretch; gap:6px; padding:10px; border:1px solid currentColor; border-radius:10px; background:var(--builder-nav-menu-bg,#1d1d1f); box-shadow:0 12px 28px rgba(0,0,0,.2); }\n`
  css += `  :is(.page, .export-fixed) .nav-inner:not(.nav-vertical):not(.nav-mobile-stack)[data-mobile-open="true"] .links { display:flex; }\n`
  css += `  :is(.page, .export-fixed) .nav-inner:not(.nav-vertical):not(.nav-mobile-stack) .links a { display:block; width:100%; padding:10px 12px; border-radius:8px; }\n`
  css += `  :is(.page, .export-fixed) .nav-inner.nav-mobile-stack { flex-direction:column; align-items:flex-start; justify-content:flex-start; gap:10px; }\n`
  css += `  :is(.page, .export-fixed) .nav-inner.nav-mobile-stack > .brand { position:static; left:auto; transform:none; order:0; margin-left:0; align-self:var(--builder-mobile-brand-align,flex-start); }\n`
  css += `  :is(.page, .export-fixed) .nav-inner.nav-mobile-stack .links { position:static; left:auto; transform:none; order:1; margin-left:0; width:100%; flex-direction:row; align-items:center; justify-content:var(--builder-mobile-links-align,flex-end); gap:16px; row-gap:6px; }\n`
  css += `}\n`
  if (options.includeCustomCss !== false) css += customCssBlock(schema?.customCss)
  return css
}

// The writers add the palette to a page after it is written; what the page's
// runtime needs is decided before that.
const PALETTE_ON_PAGE = ' data-pwb-color-mode'

// What a project's shared runtime has to do: all its pages' needs together.
function projectSource(files, schema) {
  const pages = files.map((file) => file.content).join('').replace(/<script src="(?:runtime|custom)\.js"><\/script>/g, '')
  return `${pages}${customJsBlock(schema?.customJs)}`
}

// A single, self-contained .html file. It preserves the same renderer semantics
// as public preview: absolute pages keep their exact PC/mobile designs and scale
// to the visitor's viewport width; flow pages fill the viewport naturally.
export function schemaToSingleHtml(schema, title = 'My Site', options = {}) {
  // With a colour mode (a site visitors can switch to its other palette), the
  // page's theme colours are written as variables and the head says which
  // palette is on before anything paints.
  const mode = options.colorMode || null
  const page = withoutFlowPhoneLayouts(withColorModePage((schema?.pages || [])[0] || {}, mode))
  const html = page.flowMode
    ? schemaToFlowHtml(page, title, schema, options)
    : schemaToScaledHtml(page, title, schema, options)
  return mode && !page.flowMode
    ? html.replace('</head>', () => `${colorModeHeadTags(mode)}\n  </head>`)
    : html
}

function schemaToFlowHtml(page, title, schema, { colorMode = null } = {}) {
  const css = schemaToCss(
    {
      pages: [page],
      theme: pageTheme(schema, page),
      customCss: schema?.customCss,
    },
    { includeCustomCss: false },
  )
  const html = pageHtml(page, title, 'styles.css', schema?.customJs, pageTheme(schema, page), { colorMode, fontFaces: schema?.fontFaces })
  return html.replace(
    '<link rel="stylesheet" href="styles.css" />',
    () => `<style>\n${withoutUnusedRules(css, `${html}${schema?.customCss || ''}`)}${customCssBlock(schema?.customCss)}\n    </style>`,
  )
}

// The editor's phone mockup asks for this: a desktop iframe paints a classic
// scrollbar that EATS layout width, so a 360px design would really get ~345 and
// the preview would disagree with the edit canvas — and a real phone shows no
// such bar anyway. Preview-only; the published page keeps normal scrollbars.
function overlayScrollbarCss(options = {}) {
  if (!options.overlayScrollbars) return ''
  return `      html { scrollbar-width: none; -ms-overflow-style: none; }
      html::-webkit-scrollbar { width: 0; height: 0; }
`
}

function schemaToScaledHtml(page, title = 'My Site', schema = {}, options = {}) {
  const comps = page.components || []
  const desktopW = page.canvasWidth || 1000
  const mobileW = page.mobileWidth || 390
  const desktopH = pageMinHeight(comps, 'layout', 600)
  const mobileH = pageMinHeight(comps, 'mobileLayout', 400)
  const desktopBg = cssValue(page.background || '#ffffff')
  const mobileBg = cssValue(page.backgroundMobile || page.background || '#ffffff')
  const cfg = JSON.stringify({
    breakpoint: MOBILE_BREAKPOINT,
    desktop: { w: desktopW, h: desktopH, bg: desktopBg },
    mobile: { w: mobileW, h: mobileH, bg: mobileBg },
  }).replace(/</g, '\\u003c')
  const css = schemaToCss(
    {
      pages: [page],
      theme: pageTheme(schema, page),
      customCss: schema?.customCss,
    },
    { includeCustomCss: false },
  )
  const font = pageTheme(schema, page).fontFamily
  const fixedBody = pageBody(page, { fixed: 'only', font })
  const mainBody = pageBody(page, { fixed: 'exclude', font })
  const source = `${mainBody}${fixedBody}${customJsBlock(schema?.customJs)}${options.colorMode ? PALETTE_ON_PAGE : ''}`
  const pid = cssIdent(page.id)

  return `<!DOCTYPE html>
<html lang="${pageLanguage(page)}"${pageDirAttr(page)}>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(pageSeoTitle(page, title))}</title>
    ${seoHeadTags(page, title)}${pageBehaviourStyleTag(page)}
    ${googleFontLinkTag(pageTheme(schema, page), page?.fonts)}${fontFaceStyleTag(schema, page)}
    ${runtimeNeeds(source).motion ? motionHeadTags() : ''}
    <style>
${withoutUnusedRules(css, `<div class="page p-${pid}"></div>${source}${schema?.customCss || ''}`)}
      html, body { width: 100%; min-height: 100%; overflow-x: hidden; }
      body { background: ${desktopBg}; }
      .export-viewport { width: 100%; min-height: 100vh; overflow: hidden; background: ${desktopBg}; }
      .export-stage { position: relative; display: flex; justify-content: center; width: 100%; overflow: hidden; background: inherit; }
      .export-stage .page { flex: 0 0 auto; margin: 0; transform-origin: top center; }
      .export-fixed { position: fixed; left: 0; top: 0; width: ${desktopW}px; height: 100vh; transform: scale(1); transform-origin: top left; pointer-events: none; z-index: 2147483000; }
      .export-fixed > * { pointer-events: auto; }
${overlayScrollbarCss(options)}${customCssBlock(schema?.customCss)}
    </style>
  </head>
  <body>
    <div class="export-viewport">
      <div class="export-stage">
        <div class="page p-${pid}"${pageShowAttrs(page)}>
${mainBody}
        </div>
      </div>
${fixedBody ? `      <div class="export-fixed">\n${fixedBody}\n      </div>` : ''}
    </div>
    <script data-builder-layout>
      (function () {
        var cfg = ${cfg};
        var viewport = document.querySelector('.export-viewport');
        var stage = document.querySelector('.export-stage');
        var page = document.querySelector('.page');
        var fixedLayer = document.querySelector('.export-fixed');
        function applyLayout() {
          var screenW = Math.max(1, window.innerWidth || document.documentElement.clientWidth || cfg.desktop.w);
          var screenH = Math.max(1, window.innerHeight || document.documentElement.clientHeight || cfg.desktop.h);
          var mode = screenW <= cfg.breakpoint ? cfg.mobile : cfg.desktop;
          var renderW = Math.max(screenW, mode.w);
          var scale = Math.min(1, screenW / mode.w);
          var left = Math.max(0, (screenW - renderW * scale) / 2);
          document.body.style.background = mode.bg;
          viewport.style.background = mode.bg;
          // What blocks hidden until shown give up (utils/pageShow.js).
          var h = Math.max(0, mode.h - (window.__pwbPageCut || 0));
          stage.style.height = Math.ceil(h * scale) + 'px';
          page.style.width = renderW + 'px';
          page.style.minHeight = h + 'px';
          page.style.transform = 'scale(' + scale + ')';
          if (fixedLayer) {
            fixedLayer.style.left = Math.round(left) + 'px';
            fixedLayer.style.width = renderW + 'px';
            fixedLayer.style.height = Math.ceil(screenH / scale) + 'px';
            fixedLayer.style.transform = 'scale(' + scale + ')';
            fixedLayer.style.setProperty('--design-offset', Math.max(0, (renderW - mode.w) / 2) + 'px');
          }
        }
        window.addEventListener('resize', applyLayout);
        window.__pwbApplyLayout = applyLayout;
        applyLayout();
      })();
    </script>
    ${builderInteractiveTags(source)}
    ${customJsBlock(schema?.customJs)}
  </body>
</html>`
}

// `documents`: pages edited in their source, by file name. The project's shared
// code is written for what they say, not for what the canvas drew.
export function schemaToFiles(input, { documents = {} } = {}) {
  // A site with a light/dark switch: every page, and the stylesheet they
  // share, carry both palettes, exactly as the published site does.
  const modes = (input?.pages || []).map((page) => colorModeFor(input, page))
  const schema = { ...input, pages: (input?.pages || []).map((page, index) => withoutFlowPhoneLayouts(withColorModePage(page, modes[index]))) }
  const pages = schema.pages
  const files = []
  const fileNames = pageFileNameList(pages)
  pages.forEach((page, i) => {
    const name = fileNames[i]
    files.push({
      name,
      lang: 'html',
      content: documents[name] ?? pageHtml(
        page,
        page.name || 'My Site',
        'styles.css',
        schema?.customJs,
        pageTheme(schema, page),
        { externalRuntime: true, colorMode: modes[i], fontFaces: schema?.fontFaces },
      ),
    })
  })
  files.push({
    name: 'styles.css',
    lang: 'css',
    content: `${withoutUnusedRules(schemaToCss(schema, { includeCustomCss: false }), `${projectSource(files, schema)}${schema?.customCss || ''}`, { keepVariables: true })}\n${builderInteractiveCss(projectSource(files, schema))}`,
  })
  files.push({
    name: 'custom.css',
    lang: 'css',
    content: safeCustomCss(schema?.customCss),
  })
  files.push({
    name: 'runtime.js',
    lang: 'js',
    content: builderInteractiveJs(projectSource(files, schema)),
  })
  files.push({
    name: 'custom.js',
    lang: 'js',
    content: safeCustomJs(schema?.customJs),
  })
  files.push({
    name: 'schema.json',
    lang: 'json',
    // The design as it is stored, not as it is drawn.
    content: JSON.stringify(input, null, 2),
  })
  return files
}
