import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import ScreenWait from './ScreenWait.jsx'

afterEach(() => vi.restoreAllMocks())

describe('a screen that is loading', () => {
  it('says so only when the app was opened a quarter of a second ago or more', () => {
    const at = vi.spyOn(performance, 'now').mockReturnValue(90)
    render(<><ScreenWait>just opened</ScreenWait></>)
    expect(screen.getByText('just opened').style.animationDelay).toBe('160ms')

    at.mockReturnValue(4000)
    render(<ScreenWait>later</ScreenWait>)
    expect(screen.getByText('later').style.animationDelay).toBe('0ms')
  })
})
