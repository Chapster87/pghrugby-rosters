/**
 * Roster display form of a player name.
 *
 * `"Jasmine Arment"` → `"J. Arment"`. Names already in initial form
 * (`"A. Deroy"`, `"C.J. Rosemeyer"`) and single tokens are returned unchanged,
 * so the derivation is safe to apply to every slot regardless of how the name
 * was stored.
 *
 * The stored `player_name` stays the full name; this is display-only.
 */
export function toRosterDisplayName(name: string): string {
  const trimmed = (name || "").trim()
  if (!trimmed) return ""

  const spaceIndex = trimmed.indexOf(" ")
  if (spaceIndex === -1) return trimmed

  const first = trimmed.slice(0, spaceIndex)
  const last = trimmed.slice(spaceIndex + 1).trim()

  // Already initials ("A." or "C.J.") — leave the name as-is.
  if (first.includes(".")) return trimmed

  return `${first.charAt(0).toUpperCase()}. ${last}`
}
