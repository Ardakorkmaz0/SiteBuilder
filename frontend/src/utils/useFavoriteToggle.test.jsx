// The heart on every page that lists sites, and the number beside Favorites in
// the sidebar, which has to follow it.
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { addFavorite, listFavorites, removeFavorite } from '../api/explore.js'
import { useAuthStore } from '../store/authStore.js'
import { useFavoriteCount } from './favoriteCount.js'
import { useFavoriteToggle } from './useFavoriteToggle.js'

vi.mock('../api/explore.js', () => ({ addFavorite: vi.fn(), listFavorites: vi.fn(), removeFavorite: vi.fn() }))
vi.mock('./whenIdle.js', () => ({ whenIdle: (task) => { task(); return () => {} } }))

let account = 500
beforeEach(() => {
  account += 1
  useAuthStore.setState({ user: { id: account, username: 'ada' }, token: 'test-session' })
  vi.mocked(listFavorites).mockReset().mockResolvedValue([{ id: 1 }, { id: 2 }])
  vi.mocked(addFavorite).mockReset().mockResolvedValue({})
  vi.mocked(removeFavorite).mockReset().mockResolvedValue({})
})

const useBoth = (handlers) => ({ count: useFavoriteCount(), ...useFavoriteToggle(handlers) })

it('moves the sidebar count only when the server took the change', async () => {
  const onSaved = vi.fn()
  const onFailed = vi.fn()
  const { result } = renderHook(() => useBoth({ onSaved, onFailed }))
  await waitFor(() => expect(result.current.count).toBe(2))

  await act(() => result.current.toggleFavorite({ id: 3, is_favorited: false }))
  expect(result.current.count).toBe(3)
  const change = onSaved.mock.calls[0][0]
  expect(change({ id: 3, is_favorited: false, favorite_count: 4 })).toEqual({ id: 3, is_favorited: true, favorite_count: 5 })
  expect(change({ id: 9, is_favorited: false, favorite_count: 4 })).toEqual({ id: 9, is_favorited: false, favorite_count: 4 })

  removeFavorite.mockRejectedValueOnce(new Error('offline'))
  await act(() => result.current.toggleFavorite({ id: 3, is_favorited: true }))
  expect(onFailed).toHaveBeenCalledOnce()
  expect(result.current.count).toBe(3)
})

it('does not show one account the count of another', async () => {
  const { result } = renderHook(() => useBoth({ onSaved: vi.fn(), onFailed: vi.fn() }))
  await waitFor(() => expect(result.current.count).toBe(2))
  vi.mocked(listFavorites).mockResolvedValue([])
  act(() => useAuthStore.setState({ user: { id: account + 100, username: 'grace' } }))
  expect(result.current.count).not.toBe(2)
  await waitFor(() => expect(result.current.count).toBe(0))
})
