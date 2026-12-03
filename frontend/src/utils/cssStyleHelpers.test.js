import { describe, expect, it } from 'vitest'
import {
  FONT_CHOICES,
  cssColorToHex,
  gradientParts,
  gradientPartsOf,
  isCssColor,
  isGradientStop,
  patchedGradient,
} from './cssStyleHelpers.js'

describe('cssStyleHelpers', () => {
  it('converts rgb colors to hex and clears transparent or empty inputs', () => {
    expect(cssColorToHex('rgb(37, 99, 235)')).toBe('#2563eb')
    expect(cssColorToHex('rgba(255, 0, 128, 0.5)')).toBe('#ff0080')
    expect(cssColorToHex('rgba(255, 0, 128, 0)')).toBe('')
    expect(cssColorToHex('transparent')).toBe('')
    expect(cssColorToHex('#112233')).toBe('#112233')
  })

  it('distinguishes valid gradient stops from whole-property CSS keywords', () => {
    expect(isCssColor('#2563eb')).toBe(true)
    expect(isCssColor('inherit')).toBe(true)
    expect(isCssColor('#12')).toBe(false)
    expect(isGradientStop('#2563eb')).toBe(true)
    expect(isGradientStop('inherit')).toBe(false)
    expect(isGradientStop('unset')).toBe(false)
  })

  it('parses, selects and patches two-stop linear gradients', () => {
    expect(gradientParts('linear-gradient(135deg, rgb(37, 99, 235) 0%, #0f172a 100%)')).toEqual({
      gradientFrom: '#2563eb',
      gradientTo: '#0f172a',
      gradientAngle: 135,
    })
    expect(gradientParts('radial-gradient(#fff, #000)')).toEqual({
      gradientFrom: '',
      gradientTo: '',
      gradientAngle: 160,
    })
    expect(gradientPartsOf('none', 'linear-gradient(90deg, #ff0000, #00ff00)')).toEqual({
      gradientFrom: '#ff0000',
      gradientTo: '#00ff00',
      gradientAngle: 90,
    })
    expect(patchedGradient({ gradientFrom: '', gradientTo: '', gradientAngle: 160 }, { gradientFrom: '#111111' })).toBe(
      'linear-gradient(160deg, #111111, #000000)',
    )
    expect(patchedGradient({ gradientFrom: '#111111', gradientTo: '#222222', gradientAngle: 45 }, { gradientTo: '' })).toBe('')
  })

  it('exposes the curated font choices starting with inherit and system sans', () => {
    expect(FONT_CHOICES[0]).toEqual(['', 'Inherit from the page'])
    expect(FONT_CHOICES[1]).toEqual(['system', 'System sans'])
    expect(FONT_CHOICES.some(([key]) => key === 'Inter')).toBe(true)
  })
})
