// Pure colour, font-choice and linear-gradient helpers shared by both the
// canvas properties panel (inspectorAdapters.js) and the HTML-mode DOM editor
// (htmlElementEdit.js). Kept out of htmlElementEdit.js so opening a canvas
// site does not pull the HTML-mode DOM editing modules into the initial bundle.

// 'rgb(37, 99, 235)' → '#2563eb'. Fully transparent (or unset) → '' so the
// panel can show "no background" instead of black. Pass-through for #hex.
export function cssColorToHex(value) {
  const s = String(value || '').trim()
  if (!s || s === 'transparent' || s === 'none') return ''
  if (s.startsWith('#')) return s
  const m = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i)
  if (!m) return ''
  if (m[4] !== undefined && parseFloat(m[4]) === 0) return ''
  const hex = (n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')
  return `#${hex(m[1])}${hex(m[2])}${hex(m[3])}`
}

// Does the browser read this as a colour? A half-typed code does not, and the
// writers cannot be left to refuse it: a phone value goes into a CSS variable,
// which holds whatever it is given.
export function isCssColor(value) {
  const probe = document.createElement('span').style
  probe.color = String(value ?? '')
  return probe.color !== ''
}

// These are a colour to a property as a whole, never to a stop of its gradient.
const WHOLE_PROPERTY_ONLY = /^\s*(?:inherit|initial|unset|revert|revert-layer)\s*$/i

export function isGradientStop(value) {
  return isCssColor(value) && !WHOLE_PROPERTY_ONLY.test(String(value))
}

// The curated families the panel offers. Each is a Google Font (bar the system
// stack), so picking one also means fetching it — see ensureFontLink.
export const FONT_CHOICES = [
  ['', 'Inherit from the page'],
  ['system', 'System sans'],
  ['Inter', 'Inter'],
  ['Poppins', 'Poppins'],
  ['Montserrat', 'Montserrat'],
  ['DM Sans', 'DM Sans'],
  ['Work Sans', 'Work Sans'],
  ['Space Grotesk', 'Space Grotesk'],
  ['Playfair Display', 'Playfair Display'],
  ['Fraunces', 'Fraunces'],
  ['Lora', 'Lora'],
  ['Libre Baskerville', 'Libre Baskerville'],
  ['JetBrains Mono', 'JetBrains Mono'],
]

// Our own two-stop gradient, read back so the controls round-trip. Anything
// hand-written that does not match stays untouched and simply is not shown.
export function gradientParts(value) {
  const m = String(value || '').match(
    /^linear-gradient\(\s*(-?[\d.]+)deg\s*,\s*(#[0-9a-f]{3,8}|rgba?\([^)]+\)|[a-z]+)(?:\s+0%)?\s*,\s*(#[0-9a-f]{3,8}|rgba?\([^)]+\)|[a-z]+)(?:\s+100%)?\s*\)$/i,
  )
  if (!m) return { gradientFrom: '', gradientTo: '', gradientAngle: 160 }
  return {
    gradientFrom: cssColorToHex(m[2]) || m[2],
    gradientTo: cssColorToHex(m[3]) || m[3],
    gradientAngle: Math.round(Number(m[1])),
  }
}

// The first of several candidate values that is one of our own gradients.
export function gradientPartsOf(...values) {
  for (const value of values) {
    const parts = gradientParts(value)
    if (parts.gradientFrom) return parts
  }
  return gradientParts('')
}

export function patchedGradient(current, patch) {
  // A missing stop uses the same initial colour shown by the panel. An
  // explicitly emptied stop still clears the gradient.
  const from = patch.gradientFrom !== undefined ? patch.gradientFrom : current.gradientFrom || '#ffffff'
  const to = patch.gradientTo !== undefined ? patch.gradientTo : current.gradientTo || '#000000'
  const angle = Number(patch.gradientAngle !== undefined ? patch.gradientAngle : current.gradientAngle)
  return from && to ? `linear-gradient(${Number.isFinite(angle) ? angle : 160}deg, ${from}, ${to})` : ''
}
