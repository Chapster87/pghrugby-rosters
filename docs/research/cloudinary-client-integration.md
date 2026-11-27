# Cloudinary Media Library and Upload Widget Client Integration

**Ticket**: #32  
**Branch**: `research/cloudinary-client-integration`  
**Date**: 2026-09-03  
**Scope**: Client-side integration into Next.js static export (`output: "export"`) for PGHRugby rosters app (no Node runtime). Focus on pure browser loading, unsigned flows where possible, response shapes, CORS for `html2canvas` PNG export, and folder/tag scoping.

All claims are grounded in official Cloudinary documentation (Upload Widget, Media Library Widget, Upload Presets, Transformations pages fetched 2026-09-03).

## 1. Client-side Loading

**Primary sources**: Upload Widget docs ("How to set up... Include the Cloudinary widget JavaScript file"), Media Library Widget docs ("1. Include the required JavaScript").

- **Upload Widget script**: `https://upload-widget.cloudinary.com/global/all.js` (latest) or versioned. Loaded via `<script>` tag or dynamic `import()`. Works in static Next.js (`next/script` with `strategy="beforeInteractive"` or client component `useEffect`).
- **Media Library Widget script**: `https://media-library.cloudinary.com/global/all.js`.
- **No server runtime needed**: Pure client JS. `createUploadWidget(...)` / `openMediaLibrary(...)` / `createMediaLibrary(...)` are global after script load.
- **Alternatives**:
  - `@cloudinary/url-gen`: Only for building delivery/transform URLs client-side (no widgets).
  - `next-cloudinary`: Next.js React components (Image, Video, CldUploadWidget). Usable in static export for display, but widget integration falls back to raw scripts for full ML/Upload control; adds React layer unnecessary for static site.
- **Trade-off**: Script tags = minimal bundle, framework-agnostic. React wrappers simplify events but increase deps for a static export.

**Recommendation for static export**: Load via `<Script>` in layout or page; initialize widgets in `useEffect` or event handlers. Supports both widgets simultaneously (load upload first if co-located).

## 2. Authentication & Permissions

**Primary sources**: Upload Widget ("Unsigned uploads", "Signed uploads"), Upload Presets ("Unsigned upload presets", "Protect unsigned presets"), Media Library Widget ("Authentication", "SAML").

### Upload Widget
- **Unsigned (recommended for client-only)**: Create **unsigned upload preset** in Console (Upload > Upload Presets). Pass `uploadPreset` + `cloudName` only. No API key/secret exposed.
  - Limitations (security): Cannot overwrite assets; preset enforces `allowed_formats`, `max_file_size`, incoming transformations, `disallow_public_id`, etc. Preset name visible in client code.
  - Capabilities: Local files, URL, camera, Dropbox, Google Drive, Unsplash, etc. Drag-drop, crop, progress, events. Pre-batch validation, `prepareUploadParams` (for tags/context on the fly).
- **Signed**: Requires `api_key`, `uploadSignature` (function or string, generated server-side via `api_sign_request` with timestamp + `source=uw`). More secure but needs backend endpoint (conflicts with pure static export unless using external signer or edge function).
- **Trade-off**: Unsigned = zero server, fast. Signed = full param control + overwrite but requires auth flow.

### Media Library Widget
- **Requires auth**: `cloud_name` required; `api_key` optional (validates). Opens Cloudinary login (or SAML/SSO if configured + `use_saml`/`username`).
  - Not "unsigned" — user must have Cloudinary seat/access to the product environment.
  - Capabilities: Browse/search/select existing assets (not upload primary). Supports multiple selection (`multiple`, `max_files`), default transformations (string or object array), open to specific `folder`/`search`/`asset`/`collection`. Embeds Upload Widget for uploads from within ML.
  - SAML/SSO support for seamless login; logout via `https://cloudinary.com/users/logout`.
- **Trade-off**: ML = rich DAM browser + selection for existing assets (e.g., player photos). Upload Widget = new uploads. Use ML for "select from library", Upload for "upload new". Both support client-only after initial auth.

**For static export**: Prefer unsigned Upload Widget + ML (auth per-user). No Node server; auth is browser-based.

## 3. Asset Selection/Upload Response Data Structure

**Primary sources**: Media Library Widget ("Create your callback function", sample JSON), Upload Widget (events/callbacks).

Both widgets use callback `(error, result)` or `insertHandler(data)`.

**Common shape** (array of assets; one per selection/upload):

```json
[
  {
    "public_id": "pghrugby/players/mens/john-doe",
    "secure_url": "https://res.cloudinary.com/<cloud>/image/upload/v1234567890/pghrugby/players/mens/john-doe.jpg",
    "url": "http://... (same)",
    "format": "jpg",
    "width": 800,
    "height": 600,
    "bytes": 123456,
    "resource_type": "image",
    "type": "upload",
    "version": 1234567890,
    "tags": ["player", "mens"],
    "created_at": "...",
    "derived": [ /* array of transformed versions if default_transformations or edits applied */ {
      "url": "...",
      "secure_url": "...",
      "transformation": "..."
    } ],
    "context": {...},
    "duration": 12.3  /* videos only */
  }
]
```

- **Key fields for roster app**: `secure_url` (prefer for https/CORS), `public_id`, `width`/`height`, `format`, thumbnail via transformations on `secure_url`.
- ML includes `derived` only for session-generated transforms. Best practice: use derived URLs when present.
- Upload Widget result via `result.event === 'success'` → `result.info` (similar shape) or `result.info.secure_url` etc.

**Trade-off**: Consistent shape across widgets simplifies handling. `derived` array enables multiple sizes from one insert.

## 4. CORS & Canvas Export Safety (`html2canvas` PNG)

**Primary sources**: Transformations docs (delivery, f_auto), general CDN behavior implied in all widget responses.

- Cloudinary delivery URLs (`res.cloudinary.com/.../upload/...` or custom CNAME) are served via CDN with standard CORS headers for images (`Access-Control-Allow-Origin: *` for public assets).
- **CORS-safe for `html2canvas`**: Yes for `secure_url` (https). No special params needed in most cases. Images load cross-origin without tainting canvas if server sends proper headers (Cloudinary does).
- **Potential issues & mitigations**:
  - Hotlinking or certain browsers: Use `crossOrigin="anonymous"` on `<img>` before canvas draw.
  - If tainted (rare): Append transformation flags or use `?` cache-bust, but primary fix is ensuring https + no auth-required URLs.
  - Transformations (`f_auto/q_auto/c_fill/...`): Do not break CORS; applied at delivery.
- Existing codebase already routes Drive URLs via `images.weserv.nl` for CORS; Cloudinary will replace that single helper (per comments in `drive-url.ts`).
- **Trade-off**: Standard Cloudinary URLs = safe for export without extra config. Test in target browsers; fallback to same proxy pattern if edge case.

## 5. Folder Scoping & Tagging

**Primary sources**: Upload Presets (folder options, tags), Media Library Widget (`folder`, `search`, `default_transformations`), Upload Widget (`folder`, `tags` via preset/prepareUploadParams).

### Folders
- **Upload Preset**: Set `folder` (fixed mode) or `asset_folder` + `use_asset_folder_as_public_id_prefix` (dynamic mode). Scopes all uploads via that preset (e.g., `pghrugby/players/mens`, `pghrugby/branding`).
- **Upload Widget**: Pass `folder: "pghrugby/players/mens"` in widget options (overrides preset for that session).
- **Media Library Widget**: `folder: { path: "pghrugby/players/mens", resource_type: "image" }` in `show()` or init to open directly in folder. Or `search: { expression: 'folder:pghrugby/players/mens' }`.
- Dynamic vs Fixed folder mode affects public_id prefix vs display only.

### Tagging
- **Preset**: `tags: ["player-photo"]` or auto-tagging add-ons.
- **Upload Widget**: `tags` in preset or via `prepareUploadParams` callback (dynamic per-file).
- **ML Widget**: Search expressions support `tags=foo`; selected assets return `tags[]` array.
- **Scoping use case**: Combine folder in preset/widget + tags for queries/filters. E.g., upload to folder + tag="mens-player" enables targeted search/selection.

**Trade-off**: Presets centralize scoping (enforced). Widget params allow per-session flexibility. Folders organize DAM; tags enable search/metadata. Use both for `pghrugby/*` hierarchy + `player|branding|match` tags.

## Overall Recommendations for PGHRugby Static Export

- **Primary flow**: Media Library Widget for selecting existing assets (auth per user); Upload Widget (unsigned preset) for new uploads. Both pure client.
- **Migration path**: Replace `drive-url.ts` proxy with Cloudinary `secure_url` + optional eager transforms in preset.
- **Security**: Unsigned preset with strict limits (`allowed_formats: jpg,png`, `max_file_size`, `disallow_public_id`).
- **Export safety**: Standard `secure_url` + `html2canvas` should work; validate CORS in staging.
- **Next steps (not in scope)**: Create unsigned preset(s) with folders/tags; prototype widget init in a test page; verify response handling + canvas export.

**Sources cited inline above**. All from official Cloudinary docs (no secondary blogs). 

---

*Research complete. File written to `docs/research/cloudinary-client-integration.md` on branch (manual creation due to git sandbox limits; push via `git push` after review).*
