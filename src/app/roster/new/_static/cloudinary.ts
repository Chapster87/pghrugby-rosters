/**
 * Cloudinary account configuration and DAM folder taxonomy.
 *
 * Locked in Grilling: Cloudinary credentials, folder structure, and environment
 * config. The app is a pure static export, so only the public cloud name and
 * the unsigned upload preset are available here — no API key or secret ever
 * reaches the client bundle.
 *
 * The preset itself carries the guardrails (images only, ~10MB, no overwrite,
 * no client public_id). Folder is deliberately *not* baked into the preset: the
 * widget sets it per surface via `cloudinaryFolderFor`.
 */

/** Public cloud name. Empty when the build has no Cloudinary env configured. */
export const CLOUDINARY_CLOUD_NAME =
  process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ?? ""

/** Unsigned upload preset shared by every upload surface. */
export const CLOUDINARY_UPLOAD_PRESET =
  process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET ?? ""

/**
 * True when both public values are present. Callers use this to show a clear
 * "not configured" state instead of opening a widget that cannot work.
 */
export const isCloudinaryConfigured = Boolean(
  CLOUDINARY_CLOUD_NAME && CLOUDINARY_UPLOAD_PRESET
)

/**
 * When true, the Media Library uses SAML SSO (e.g. Google Workspace as the
 * IdP), so an Operator with an active SSO session can skip the Cloudinary
 * login. Requires SAML to be configured on the Cloudinary account; leave it
 * off otherwise.
 */
export const CLOUDINARY_USE_SAML =
  process.env.NEXT_PUBLIC_CLOUDINARY_USE_SAML === "true"

/** Widget scripts. Both are plain browser globals served from Cloudinary's CDN. */
export const CLOUDINARY_UPLOAD_WIDGET_SRC =
  "https://upload-widget.cloudinary.com/global/all.js"

export const CLOUDINARY_MEDIA_LIBRARY_SRC =
  "https://media-library.cloudinary.com/global/all.js"

/** The image surfaces that can hold a Cloudinary asset. */
export type CloudinarySurface =
  | "playerPhoto"
  | "clubLogo"
  | "background"
  | "sponsor"

/**
 * DAM folder for a surface.
 *
 * Player photos are League-split and year-scoped by the *current calendar year
 * at upload time* (not the match date, and not a season picker). Branding,
 * backgrounds and sponsors are shared and never year-scoped.
 */
export function cloudinaryFolderFor(
  surface: CloudinarySurface,
  options: { league?: "mens" | "womens"; year?: number } = {}
): string {
  switch (surface) {
    case "playerPhoto": {
      const year = options.year ?? new Date().getFullYear()
      const league = options.league ?? "mens"
      return `rosters/${year}/${league}`
    }
    case "clubLogo":
      return "rosters/branding"
    case "background":
      return "rosters/backgrounds"
    case "sponsor":
      return "rosters/sponsors"
  }
}
