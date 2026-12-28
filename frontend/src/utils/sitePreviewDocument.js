import { getPublicSite, getSite } from '../api/sites.js'
import { withoutExecutableScripts } from './htmlRuntime.js'
import { schemaToResponsiveHtml } from './responsiveHtml.js'

// The page a site's thumbnail shows, kept per site so a card that is mounted
// again does not fetch it again. `source` is 'owner' or 'public'.
const cache = new Map() // site.id -> html doc string
const inflight = new Map() // `${source}:${site.id}` -> Promise<string>

function buildDocument(site) {
  // Where the home page is an HTML document it comes with the page; an old or a
  // public site has it on the site.
  const html = [site.html, site.schema?.pages?.[0]?.html].find((text) => text?.trim())
  return withoutExecutableScripts(html || schemaToResponsiveHtml(site.schema, site.title))
}

// The page, if some thumbnail already built it.
export function builtPreview(siteId) {
  return cache.get(siteId) || null
}

// Previews of the same site share one request instead of firing duplicates.
export function loadPreview(site, source) {
  if (cache.has(site.id)) return Promise.resolve(cache.get(site.id))
  const key = `${source}:${site.id}`
  if (!inflight.has(key)) {
    const request = (source === 'public' ? getPublicSite(site.slug) : getSite(site.id))
      .then((full) => {
        const html = buildDocument(full)
        cache.set(site.id, html)
        return html
      })
      .finally(() => inflight.delete(key))
    inflight.set(key, request)
  }
  return inflight.get(key)
}
