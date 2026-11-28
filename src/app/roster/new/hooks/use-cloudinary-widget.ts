"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { useAuth } from "@/hooks/use-auth"

import {
  openMediaLibrary,
  openUploadWidget,
  type CloudinaryAsset,
  type CloudinaryWidgetOptions,
} from "../_helpers/cloudinary-widget"
import { isCloudinaryConfigured } from "../_static/cloudinary"

export type CloudinaryWidgetStatus = "idle" | "loading" | "ready" | "error"

export type UseCloudinaryWidgetResult = {
  /** False when the build has no Cloudinary env — show a disabled state. */
  configured: boolean
  status: CloudinaryWidgetStatus
  /** Operator-facing message from the last failure, or null. */
  error: string | null
  clearError: () => void
  /**
   * Upload a new file. Resolves with the asset, or `null` when the Operator
   * closed the widget without uploading.
   */
  upload: (options: CloudinaryWidgetOptions) => Promise<CloudinaryAsset | null>
  /**
   * Pick an existing asset from the Media Library. Resolves with the selection,
   * or `[]` when nothing was inserted.
   */
  pick: (options: CloudinaryWidgetOptions) => Promise<CloudinaryAsset[]>
}

/**
 * Cloudinary widget launcher for a panel.
 *
 * Scripts load lazily on first use rather than on mount, so opening the builder
 * does not pull two third-party bundles for Operators who never touch an image.
 * Closing a widget is not an error — it resolves empty and leaves the caller's
 * existing value alone.
 */
export function useCloudinaryWidget(): UseCloudinaryWidgetResult {
  const [status, setStatus] = useState<CloudinaryWidgetStatus>("idle")
  const [error, setError] = useState<string | null>(null)
  const { user } = useAuth()

  // Avoid setting state after the panel unmounts mid-widget.
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const clearError = useCallback(() => setError(null), [])

  const run = useCallback(
    async <T>(task: () => Promise<T>, fallback: T): Promise<T> => {
      if (!isCloudinaryConfigured) {
        if (mountedRef.current) {
          setStatus("error")
          setError(
            "Cloudinary is not configured. Set NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME and NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET."
          )
        }
        return fallback
      }

      if (mountedRef.current) {
        setStatus("loading")
        setError(null)
      }

      try {
        const result = await task()
        if (mountedRef.current) setStatus("ready")
        return result
      } catch (caught) {
        if (mountedRef.current) {
          setStatus("error")
          setError(
            caught instanceof Error
              ? caught.message
              : "The Cloudinary widget could not be opened."
          )
        }
        return fallback
      }
    },
    []
  )

  const upload = useCallback(
    (options: CloudinaryWidgetOptions) =>
      run<CloudinaryAsset | null>(() => openUploadWidget(options), null),
    [run]
  )

  // The Media Library has no close callback, so its promise only settles on
  // insert. Do not hold a "loading" status for it — the modal is the feedback,
  // and a dismissed widget must not leave the button spinning.
  const pick = useCallback(
    async (options: CloudinaryWidgetOptions): Promise<CloudinaryAsset[]> => {
      if (!isCloudinaryConfigured) {
        if (mountedRef.current) {
          setStatus("error")
          setError(
            "Cloudinary is not configured. Set NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME and NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET."
          )
        }
        return []
      }
      if (mountedRef.current) setError(null)
      try {
        return await openMediaLibrary({ ...options, username: user?.email })
      } catch (caught) {
        if (mountedRef.current) {
          setStatus("error")
          setError(
            caught instanceof Error
              ? caught.message
              : "The Cloudinary Media Library could not be opened."
          )
        }
        return []
      }
    },
    [user]
  )

  return {
    configured: isCloudinaryConfigured,
    status,
    error,
    clearError,
    upload,
    pick,
  }
}
