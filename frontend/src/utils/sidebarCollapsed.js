import { useSyncExternalStore } from 'react'

// Whether the desktop sidebar is folded to its icons. The header draws the
// button and the page shell reserves the width, so both read it from here.
const STORAGE_KEY = 'pwb_sidebar_collapsed'
const listeners = new Set()
let remembered = null

function read() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return remembered === true
  }
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setSidebarCollapsed(collapsed) {
  remembered = collapsed
  try {
    localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0')
  } catch {
    // Blocked storage: the choice lasts until the tab closes.
  }
  for (const listener of listeners) listener()
}

export function useSidebarCollapsed() {
  return useSyncExternalStore(subscribe, read)
}
