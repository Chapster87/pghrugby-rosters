/**
 * Client-side Cloudinary widget integration for the static export.
 *
 * Both widgets are plain browser globals loaded from Cloudinary's CDN — no
 * server runtime, no API secret. The Upload Widget uses the unsigned preset;
 * the Media Library Widget authenticates the Operator against their own
 * Cloudinary seat.
 *
 * Findings behind this module: docs/research/cloudinary-client-integration.md
 *
 * Every entry point resolves rather than throws for the ordinary "nothing
 * happened" outcomes (user closed the widget, no selection made) so callers can
 * keep the existing value without special-casing. Genuine failures reject with
 * an Error whose message is safe to show to an Operator.
 */

import {
  CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_MEDIA_LIBRARY_SRC,
  CLOUDINARY_UPLOAD_PRESET,
  CLOUDINARY_UPLOAD_WIDGET_SRC,
  CLOUDINARY_USE_SAML,
  cloudinaryFolderFor,
  isCloudinaryConfigured,
  type CloudinarySurface,
} from "../_static/cloudinary"

/** A picked or uploaded asset, normalised from either widget's response. */
export type CloudinaryAsset = {
  /** Cloudinary-assigned id, e.g. `rosters/2026/mens/jane-doe`. */
  publicId: string
  /** HTTPS delivery URL — CORS-safe for `html2canvas` export. */
  secureUrl: string
  format: string
  width: number
  height: number
  bytes: number
  resourceType: string
  createdAt: string
  tags: string[]
}

/** Options shared by both widget entry points. */
export type CloudinaryWidgetOptions = {
  /** Which surface is being edited — decides the DAM folder. */
  surface: CloudinarySurface
  /** Required for `playerPhoto` (the library is League-split). */
  league?: "mens" | "womens"
  /** Override the calendar year used in the player-photo folder. */
  year?: number
  /** Operator email, pre-filled for SAML SSO when enabled. */
  username?: string
}

/** Raw asset shape returned by the widgets (subset we rely on). */
type RawAsset = {
  public_id?: string
  secure_url?: string
  url?: string
  format?: string
  width?: number
  height?: number
  bytes?: number
  resource_type?: string
  created_at?: string
  tags?: string[]
}

type UploadWidgetResult = {
  event?: string
  info?: RawAsset
}

type UploadWidgetInstance = {
  open: () => void
  close: () => void
}

type MediaLibraryInstance = {
  show: () => void
  hide: () => void
}

type CloudinaryGlobal = {
  createUploadWidget?: (
    options: Record<string, unknown>,
    callback: (
      error: { message?: string } | null,
      result: UploadWidgetResult
    ) => void
  ) => UploadWidgetInstance
  createMediaLibrary?: (
    options: Record<string, unknown>,
    insertHandler: (data: { assets?: RawAsset[] }) => void
  ) => MediaLibraryInstance
}

declare global {
  interface Window {
    cloudinary?: CloudinaryGlobal
  }
}

/** Normalise either widget's asset payload; null when it lacks a usable URL. */
function toAsset(raw: RawAsset | undefined): CloudinaryAsset | null {
  const secureUrl = (raw?.secure_url ?? raw?.url ?? "").trim()
  if (!secureUrl) return null
  return {
    publicId: raw?.public_id ?? "",
    secureUrl,
    format: raw?.format ?? "",
    width: raw?.width ?? 0,
    height: raw?.height ?? 0,
    bytes: raw?.bytes ?? 0,
    resourceType: raw?.resource_type ?? "image",
    createdAt: raw?.created_at ?? "",
    tags: raw?.tags ?? [],
  }
}

/**
 * Inject a Cloudinary script once and resolve when its global is available.
 * Repeat calls share the same in-flight promise, so several panels opening at
 * once cannot double-load the script.
 */
function loadScript(src: string, isReady: () => boolean): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Cloudinary widgets need a browser."))
  }
  if (isReady()) return Promise.resolve()

  const existing = document.querySelector<HTMLScriptElement>(
    `script[src="${src}"]`
  )
  if (existing?.dataset.loaded === "true") return Promise.resolve()

  return new Promise<void>((resolve, reject) => {
    const script = existing ?? document.createElement("script")
    script.src = src
    script.async = true

    script.addEventListener("load", () => {
      script.dataset.loaded = "true"
      if (isReady()) resolve()
      else reject(new Error("Cloudinary widget script loaded but is unusable."))
    })
    script.addEventListener("error", () => {
      script.remove()
      reject(new Error("Could not load the Cloudinary widget script."))
    })

    if (!existing) document.head.appendChild(script)
  })
}

let uploadWidgetLoad: Promise<void> | null = null
let mediaLibraryLoad: Promise<void> | null = null

/** Load the Upload Widget global. */
export function loadUploadWidget(): Promise<void> {
  uploadWidgetLoad ??= loadScript(
    CLOUDINARY_UPLOAD_WIDGET_SRC,
    () => typeof window.cloudinary?.createUploadWidget === "function"
  )
  return uploadWidgetLoad
}

/** Load the Media Library Widget global. */
export function loadMediaLibrary(): Promise<void> {
  mediaLibraryLoad ??= loadScript(
    CLOUDINARY_MEDIA_LIBRARY_SRC,
    () => typeof window.cloudinary?.createMediaLibrary === "function"
  )
  return mediaLibraryLoad
}

function assertConfigured(): void {
  if (!isCloudinaryConfigured) {
    throw new Error(
      "Cloudinary is not configured. Set NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME and NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET."
    )
  }
}

/**
 * Open the Upload Widget for a new file.
 *
 * Resolves with the uploaded asset, or `null` when the Operator closes the
 * widget without uploading. Rejects when the widget reports an error.
 */
export async function openUploadWidget(
  options: CloudinaryWidgetOptions
): Promise<CloudinaryAsset | null> {
  assertConfigured()
  await loadUploadWidget()

  const createUploadWidget = window.cloudinary?.createUploadWidget
  if (!createUploadWidget) {
    throw new Error("Cloudinary Upload Widget is unavailable.")
  }

  const folder = cloudinaryFolderFor(options.surface, {
    league: options.league,
    year: options.year,
  })

  return new Promise<CloudinaryAsset | null>((resolve, reject) => {
    let settled = false
    const settle = (fn: () => void) => {
      if (settled) return
      settled = true
      fn()
    }

    const widget = createUploadWidget(
      {
        cloudName: CLOUDINARY_CLOUD_NAME,
        uploadPreset: CLOUDINARY_UPLOAD_PRESET,
        // Folder is set per surface; the preset deliberately has none.
        folder,
        sources: ["local", "url", "camera"],
        multiple: false,
        cropping: false,
        // Preset guardrails already enforce these; repeated here so the widget
        // rejects a bad file before it ever leaves the browser.
        clientAllowedFormats: ["jpg", "jpeg", "png", "webp", "gif"],
        maxFileSize: 10_000_000,
      },
      (error, result) => {
        if (error) {
          settle(() =>
            reject(new Error(error.message ?? "Cloudinary upload failed."))
          )
          return
        }
        switch (result.event) {
          case "success": {
            const asset = toAsset(result.info)
            settle(() =>
              asset
                ? resolve(asset)
                : reject(new Error("Cloudinary returned no image URL."))
            )
            break
          }
          case "close":
          case "abort":
            // Closed without uploading — keep whatever was there before.
            settle(() => resolve(null))
            break
          default:
            // queued / display-changed / progress: keep waiting.
            break
        }
      }
    )

    widget.open()
  })
}

/**
 * Open the Media Library Widget to pick an existing asset.
 *
 * Resolves with the selected assets, or `[]` when the Operator closes the
 * widget without inserting. The Media Library has no close callback, so a
 * dismissed widget leaves this promise pending rather than resolving `[]` —
 * callers should not block UI on it.
 */
export async function openMediaLibrary(
  options: CloudinaryWidgetOptions
): Promise<CloudinaryAsset[]> {
  assertConfigured()
  await loadMediaLibrary()

  const createMediaLibrary = window.cloudinary?.createMediaLibrary
  if (!createMediaLibrary) {
    throw new Error("Cloudinary Media Library Widget is unavailable.")
  }

  const folder = cloudinaryFolderFor(options.surface, {
    league: options.league,
    year: options.year,
  })

  return new Promise<CloudinaryAsset[]>((resolve) => {
    const widget = createMediaLibrary(
      {
        cloud_name: CLOUDINARY_CLOUD_NAME,
        // Open straight into the surface's folder so Operators are not hunting.
        folder: { path: folder, resource_type: "image" },
        multiple: false,
        max_files: 1,
        default_transformations: [[{ quality: "auto" }]],
        // SAML SSO: when the account is configured for it, an Operator with an
        // active SSO session skips the Cloudinary login. `username` pre-fills
        // the identity so the IdP can match the session.
        ...(CLOUDINARY_USE_SAML ? { use_saml: true } : {}),
        ...(options.username ? { username: options.username } : {}),
      },
      (data) => {
        const assets = (data.assets ?? [])
          .map(toAsset)
          .filter((asset): asset is CloudinaryAsset => asset !== null)
        widget.hide()
        resolve(assets)
      }
    )

    widget.show()
  })
}
