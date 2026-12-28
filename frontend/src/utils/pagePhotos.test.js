import { describe, expect, it } from 'vitest'
import { pagePictures } from './pagePhotos.js'

describe('the pictures of a page', () => {
  it('finds them in tags and styles, in order and once', () => {
    const html = `
      <style>.hero { background: linear-gradient(red, blue), url("https://cdn.example/hero.jpg") }</style>
      <img alt="" src="/media/a.webp?x=1&amp;y=2"><img src='https://cdn.example/hero.jpg'>
      <div style="background-image:url(&quot;/media/b.png&quot;)"></div>
      <i style="background:url(data:image/png;base64,AAAA)"></i>`
    expect(pagePictures(html)).toEqual([
      'https://cdn.example/hero.jpg', '/media/a.webp?x=1&y=2', '/media/b.png', 'data:image/png;base64,AAAA',
    ])
  })

  it('leaves out drawings, scripts and other addresses', () => {
    const html = `<img src="/logo.svg"><img src="data:image/svg+xml,%3Csvg%3E"><img src="javascript:alert(1)">
      <img src="//evil.example/x.png"><i style="background:url(#gradient)"></i>`
    expect(pagePictures(html)).toEqual([])
    expect(pagePictures(null)).toEqual([])
  })

  it('stops at the limit', () => {
    expect(pagePictures('<img src="/1.png"><img src="/2.png"><img src="/3.png">', 2)).toEqual(['/1.png', '/2.png'])
  })
})
