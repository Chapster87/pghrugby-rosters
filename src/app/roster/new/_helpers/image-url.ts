/**
 * One place every image URL in the app flows through, whatever its source.
 *
 * Three kinds of value arrive here:
 *
 * 1. **Cloudinary delivery URLs** (`res.cloudinary.com/...`) — already HTTPS
 *    and CORS-open, so they pass through untouched. This is the destination
 *    state for all new assets.
 * 2. **Google Drive share links** — legacy. Drive's own image URLs don't send
 *    the CORS headers needed to export a canvas PNG, and they often block
 *    hotlinking. Routing through images.weserv.nl returns the same photo in a
 *    form that is reliably embeddable (and CORS-friendly for html2canvas).
 * 3. **Anything else** — any direct image URL works as-is.
 *
 * Mixed sources are supported indefinitely: saved Rosters keep whatever URL
 * they froze, so legacy Drive photos must keep rendering.
 *
 * `drive-url.ts` stays in place and keeps serving the existing call sites
 * unchanged; this helper is the superset that the Cloudinary-aware surfaces
 * (Player Library, Branding) adopt as they migrate. Both must keep working.
 *
 * @param maxWidth Drive thumbnail width (w1000 suits headshots; larger for
 *   full-bleed background images). Ignored for Cloudinary and other URLs.
 */
export function toEmbeddableImageUrl(
  url: string,
  options: { maxWidth?: number } = {}
): string {
  const trimmed = (url || "").trim()
  if (!trimmed) return trimmed

  if (isCloudinaryUrl(trimmed)) return toSecureCloudinaryUrl(trimmed)

  const match =
    trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/) ||
    trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/)

  if (match?.[1]) {
    const maxWidth = options.maxWidth ?? 1000
    const driveUrl = `drive.google.com/thumbnail?id=${match[1]}&sz=w${maxWidth}`
    return `https://images.weserv.nl/?url=${encodeURIComponent(driveUrl)}`
  }

  return trimmed
}

/** True for a Cloudinary delivery URL (any resource type). */
export function isCloudinaryUrl(url: string): boolean {
  return /^https?:\/\/res\.cloudinary\.com\//i.test((url || "").trim())
}

/**
 * Cloudinary hands back `secure_url` as HTTPS, but a pasted `http://` variant
 * would taint the export canvas. Upgrade it; leave everything else alone.
 */
function toSecureCloudinaryUrl(url: string): string {
  return url.replace(/^http:\/\//i, "https://")
}

const CLOUDINARY_UPLOAD_SEGMENT = "/image/upload/"

/**
 * A resized Cloudinary delivery URL for editor thumbnails.
 *
 * Inserts a transformation segment directly after `/image/upload/`, which
 * composes correctly with any transformation already present and with the
 * `v<version>` segment. Non-Cloudinary URLs are returned unchanged so legacy
 * Drive photos still render (just at their original size).
 *
 * Deliberately avoids `f_auto`: the graphic is captured by html2canvas, which
 * is happier with the original format.
 */
export function cloudinaryThumbUrl(url: string, width: number): string {
  const trimmed = (url || "").trim()
  if (!isCloudinaryUrl(trimmed)) return trimmed

  const secure = toSecureCloudinaryUrl(trimmed)
  const index = secure.indexOf(CLOUDINARY_UPLOAD_SEGMENT)
  if (index === -1) return secure

  const head = secure.slice(0, index + CLOUDINARY_UPLOAD_SEGMENT.length)
  const tail = secure.slice(index + CLOUDINARY_UPLOAD_SEGMENT.length)
  return `${head}w_${Math.round(width)},c_fill,q_auto/${tail}`
}
