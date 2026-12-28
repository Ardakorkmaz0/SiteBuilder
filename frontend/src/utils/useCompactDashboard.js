import { useMediaQuery } from './useMediaQuery.js'

// The dashboard has two faces. Up to 920px (phones and small tablets) it draws
// the compact one: a top bar, a bottom navigation bar, and a page's options
// stacked above its list. From 921px up it has the sidebar and the wide pages.
// The breakpoint is the one ui/studio.css is written for: change both together.
//
// Asked as "is this a desktop?", so a place without matchMedia (or one that
// says no to everything, as the test setup does) gets the compact face.
export const DESKTOP_DASHBOARD_QUERY = '(min-width: 921px)'

export function useCompactDashboard() {
  return !useMediaQuery(DESKTOP_DASHBOARD_QUERY)
}
