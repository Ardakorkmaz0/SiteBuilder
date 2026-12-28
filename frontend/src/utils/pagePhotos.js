const PICTURE = /<img\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)')|\burl\(\s*(?:"([^"]*)"|'([^']*)'|&quot;(.*?)&quot;|([^"'()\s]+))\s*\)/gi
// A web address, a path of this app or a picture written into the page.
// Drawings (SVG) are logos and patterns, not photos.
const USABLE = /^(?:https?:\/\/|\/(?!\/)|data:image\/(?:jpeg|png|webp|avif)[;,])/i

// The pictures a page uses, in the order it names them, in <img> tags and in
// its styles. At most `limit`.
export function pagePictures(html, limit = 6) {
  const found = new Set()
  for (const match of String(html || '').matchAll(PICTURE)) {
    const address = (match.slice(1).find(Boolean) || '').replaceAll('&amp;', '&').trim()
    if (USABLE.test(address) && !/\.svg(?:[?#]|$)/i.test(address)) found.add(address)
    if (found.size >= limit) break
  }
  return [...found]
}

const MIN_WIDTH = 900

// Resolves to the first of them that is wide enough to stand behind a title,
// or to ''. Icons and portraits are not.
export async function findPhoto(html) {
  for (const address of pagePictures(html)) {
    const image = new Image()
    image.src = address
    try {
      await image.decode()
    } catch {
      continue
    }
    if (image.naturalWidth >= MIN_WIDTH && image.naturalWidth >= image.naturalHeight) return address
  }
  return ''
}
