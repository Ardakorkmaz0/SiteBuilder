// The categories a site can be in (Site.CATEGORY_CHOICES on the server), with
// '' for all of them.
export const SITE_CATEGORIES = [
  ['', 'All'],
  ['portfolio', 'Portfolio'],
  ['business', 'Business'],
  ['blog', 'Blog'],
  ['landing', 'Landing'],
  ['shop', 'Shop'],
  ['personal', 'Personal'],
  ['other', 'Other'],
]

const LABELS = new Map(SITE_CATEGORIES)

export function categoryLabel(category, t) {
  return category && LABELS.has(category) ? t(LABELS.get(category)) : ''
}
