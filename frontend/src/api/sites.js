import client from './client.js'
import { detectInitialLanguage } from '../i18n/language.js'
import {
  advanceSyncedRevision,
  forgetSyncedSite,
  prepareSiteSave,
  rememberSyncedSite,
} from '../utils/schemaPatch.js'

export const listSites = () => client.get('/sites/').then((r) => r.data)

export const createSite = (title, payload = {}) =>
  client.post('/sites/', { title, ...payload }).then((r) => {
    rememberSyncedSite(r.data)
    return r.data
  })

// The home page's document comes once, in the schema; `html` only where it is
// not the same (a site from before pages had documents of their own).
export const getSite = (id) =>
  client.get(`/sites/${id}/`, { params: { home_html: 'once' } }).then((r) => {
    rememberSyncedSite(r.data)
    return r.data
  })

export const updateSite = (id, payload, { saveSource = 'manual' } = {}) => {
  const { method, body, commit } = prepareSiteSave(id, payload)
  return client[method](`/sites/${id}/`, body, {
    headers: {
      'X-Site-Save-Source': saveSource,
      'X-Site-Omit-Content': '1',
    },
  }).then((r) => {
    commit(r.data?.revision)
    return r.data
  }).catch((err) => {
    if (err?.response?.status === 409) forgetSyncedSite(id)
    throw err
  })
}

export const patchSite = (id, payload) =>
  client.patch(`/sites/${id}/`, payload).then((r) => r.data)

// Draft and live are apart: a save changes the draft; these change what
// visitors see. "Copy live to draft" puts the live version back in the draft
// (the draft it replaces is kept in the history).
export const liveToDraft = (id) =>
  client.post(`/sites/${id}/live-to-draft/`).then((r) => {
    rememberSyncedSite(r.data)
    return r.data
  })

// Send an older version live with the pages rendered from it; the draft is
// left as it is.
export const sendVersionLive = (id, versionId, pages, baseRevision) =>
  client.patch(`/sites/${id}/`, {
    published: true,
    published_pages: pages,
    live_from_version: versionId,
    ...(baseRevision != null ? { base_revision: baseRevision } : {}),
  }).then((r) => {
    advanceSyncedRevision(id, baseRevision, r.data?.revision)
    return r.data
  })

export const deleteSite = (id) => client.delete(`/sites/${id}/`)

// "Use this": clone a public site into your account as a fresh draft.
// The copy is named in the editor's language ("… (kopya)").
export const cloneSite = (slug) =>
  client.post(`/sites/clone/${slug}/`, { language: detectInitialLanguage() }).then((r) => r.data)

export const getPublicSite = (slug, { draft = false } = {}) =>
  client.get(`/public/sites/${slug}/${draft ? '?draft=1' : ''}`).then((r) => r.data)

// Record one real view. The GET above is side-effect-free; this is what counts.
export const countSiteView = (slug) =>
  client.post(`/public/sites/${slug}/view/`, {
    path: window.location.hash || '/',
    referrer: document.referrer || '',
  }).then((r) => r.data)

export const submitSiteForm = (slug, data, page = '') =>
  client.post(`/public/sites/${slug}/submit/`, { data, page }).then((r) => r.data)

export const listSiteSubmissions = (siteId) =>
  client.get(`/sites/${siteId}/submissions/`).then((r) => r.data)

export const updateSiteSubmission = (siteId, submissionId, isRead = true) =>
  client.patch(`/sites/${siteId}/submissions/${submissionId}/`, { is_read: isRead }).then((r) => r.data)

export const deleteSiteSubmission = (siteId, submissionId) =>
  client.delete(`/sites/${siteId}/submissions/${submissionId}/`)

export const getSiteAnalytics = (siteId) =>
  client.get(`/sites/${siteId}/analytics/`).then((r) => r.data)

export const listSiteComments = (siteId) =>
  client.get(`/sites/${siteId}/comments/`).then((r) => r.data)

export const resolveSiteComment = (siteId, commentId, resolved = true) =>
  client.patch(`/sites/${siteId}/comments/${commentId}/resolve/`, { resolved }).then((r) => r.data)

export const regenerateReviewLink = (siteId) =>
  client.post(`/sites/${siteId}/review-link/regenerate/`).then((r) => r.data)

// Who may open this project's link: read it, change the mode, add or remove a
// named person. One address either way — narrowing sharing never means
// sending everyone a new link.
export const getShareState = (siteId) =>
  client.get(`/sites/${siteId}/share/`).then((r) => r.data)

export const setShareState = (siteId, payload) =>
  client.post(`/sites/${siteId}/share/`, payload).then((r) => r.data)

export const getDomainSetup = (siteId) =>
  client.get(`/sites/${siteId}/domain/`).then((r) => r.data)

// Verify account-bound TXT ownership and routing to this host. DNS verification
// allows the TLS layer to request a certificate; it does not prove HTTPS readiness.
export const verifyDomain = (siteId) =>
  client.post(`/sites/${siteId}/domain/verify/`).then((r) => r.data)

export const configureDomain = (siteId, domain) =>
  client.post(`/sites/${siteId}/domain/`, { domain }).then((r) => r.data)

// One page goes live: `page` is its entry from publishedPagesFor.
export const sendPageLive = (id, page, baseRevision) =>
  client.post(`/sites/${id}/page-live/`, {
    page,
    ...(baseRevision != null ? { base_revision: baseRevision } : {}),
  }).then((r) => {
    advanceSyncedRevision(id, baseRevision, r.data?.revision)
    return r.data
  })

// Keep a page off the public site, or stop keeping it off.
export const setPageHidden = (id, pageId, hidden, baseRevision) =>
  client.post(`/sites/${id}/page-visibility/`, {
    page_id: pageId,
    hidden,
    ...(baseRevision != null ? { base_revision: baseRevision } : {}),
  }).then((r) => {
    advanceSyncedRevision(id, baseRevision, r.data?.revision)
    return r.data
  })

// Take a change to the live site back (or bring it back): `snapshot` is the
// `live_undo` of the response that made the change.
export const swapLiveChange = (id, snapshot, baseRevision) =>
  client.post(`/sites/${id}/live-undo/`, {
    snapshot,
    ...(baseRevision != null ? { base_revision: baseRevision } : {}),
  }).then((r) => {
    advanceSyncedRevision(id, baseRevision, r.data?.revision)
    return r.data
  })

export const getReviewSite = (token) =>
  client.get(`/public/reviews/${token}/`).then((r) => r.data)

export const submitReviewComment = (token, payload) =>
  client.post(`/public/reviews/${token}/`, payload).then((r) => r.data)

// Flag a published site for moderation (one report per user per site).
export const reportSite = (siteId, reason, detail = '') =>
  client.post(`/sites/${siteId}/report/`, { reason, detail }).then((r) => r.data)
