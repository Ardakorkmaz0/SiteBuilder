import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import LanguageProvider from '../../i18n/LanguageProvider.jsx'
import { OwnerSiteCard, OwnerSiteTable } from './OwnerSiteCard.jsx'
import { setDesktopViewport } from '../../test/desktopViewport.js'
import { focusoutWithoutRelatedTarget } from '../../test/focusoutWithoutRelatedTarget.js'

const bakery = { id: 42, title: 'Bakery', slug: 'bakery', published: false }
const ACTIONS = ['preview', 'edit', 'rename', 'togglePin', 'duplicate', 'exportProject', 'remove']
let phoneViewport

beforeAll(() => {
  // The preview waits to be on screen, and measures its box, before it draws.
  class Observer {
    observe() {}
    disconnect() {}
  }
  globalThis.IntersectionObserver ??= Observer
  globalThis.ResizeObserver ??= Observer
})

beforeEach(() => {
  localStorage.setItem('pwb_language', 'en')
  phoneViewport = setDesktopViewport()
})
afterEach(() => phoneViewport())

const spies = () => Object.fromEntries(ACTIONS.map((name) => [name, vi.fn()]))
const menuButton = () => screen.getByRole('button', { name: 'Project actions: Bakery' })
const inApp = (children) => render(<LanguageProvider><MemoryRouter>{children}</MemoryRouter></LanguageProvider>)

function renderCard(props = {}) {
  const actions = spies()
  inApp(<><OwnerSiteCard site={bakery} actions={actions} {...props} /><button type="button">Next card</button></>)
  return actions
}

describe('a project card', () => {
  // The picture linked to the editor too, but had no words: a screen reader met
  // a link called nothing, once per project.
  it('offers one named way into the editor, and a named preview', async () => {
    const actions = renderCard()
    const links = screen.getAllByRole('link').filter((link) => link.getAttribute('href') === '/editor/42')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAccessibleName('Continue editing: Bakery')
    await userEvent.click(screen.getByRole('button', { name: 'Preview site: Bakery' }))
    expect(actions.preview).toHaveBeenCalledExactlyOnceWith(bakery, expect.anything())
  })
})

describe.each([['desktop menu', true], ['phone sheet', false]])('the actions in the %s', (_, desktop) => {
  beforeEach(() => { if (!desktop) phoneViewport() })

  it('runs the action chosen, with the site, and closes', async () => {
    const user = userEvent.setup()
    const actions = renderCard({ site: { ...bakery, published: true } })
    for (const [label, name] of [
      ['Preview', 'preview'], ['Continue editing', 'edit'], ['Rename', 'rename'], ['Pin project', 'togglePin'],
      ['Duplicate site', 'duplicate'], ['Export project', 'exportProject'], ['Delete site', 'remove'],
    ]) {
      await user.click(menuButton())
      expect(screen.getByRole('menuitem', { name: 'Open live site' }).getAttribute('href')).toMatch(/\/s\/bakery\/$/)
      await user.click(screen.getByRole('menuitem', { name: label }))
      expect(actions[name]).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 42 }), expect.anything())
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    }
  })

  it('moves with the arrow keys, skips a pending action and gives focus back on Esc', async () => {
    const user = userEvent.setup()
    renderCard({ busyAction: 'duplicate-42' })
    menuButton().focus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Preview' })).toHaveFocus()
    expect(screen.getByRole('menuitem', { name: 'Duplicating…' })).toBeDisabled()
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Export project' })).toHaveFocus()
    await user.keyboard('{End}')
    expect(screen.getByRole('menuitem', { name: 'Delete site' })).toHaveFocus()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    expect(menuButton()).toHaveFocus()
  })
})

// Tab past the last item must close the menu, not leave it over the next card.
it('closes its menu when Tab moves on past it', async () => {
  const user = userEvent.setup()
  renderCard()
  menuButton().focus()
  await user.keyboard('{ArrowDown}{End}')
  expect(screen.getByRole('menuitem', { name: 'Delete site' })).toHaveFocus()
  const restore = focusoutWithoutRelatedTarget()
  try {
    await user.tab()
    expect(screen.getByRole('button', { name: 'Next card' })).toHaveFocus()
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
  } finally {
    restore()
  }
})

it('has the same way in and the same menu in the list view', async () => {
  const user = userEvent.setup()
  const actions = spies()
  inApp(<OwnerSiteTable sites={[bakery]} pinnedIds={new Set([42])} actions={actions} />)
  expect(screen.getByRole('article', { name: 'Bakery' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Continue editing: Bakery' })).toHaveAttribute('href', '/editor/42')
  await user.click(menuButton())
  expect(screen.queryByRole('menuitem', { name: 'Open live site' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('menuitem', { name: 'Unpin project' }))
  expect(actions.togglePin).toHaveBeenCalledOnce()
})
