import type { LeagueId } from "../../roster/_static/cloud-roster"

/** A row from `public.players` — a first-class player entity. */
export type PlayerRow = {
  id: string
  display_name: string
  /** Given name when known; null for legacy initial-only names. */
  first_name: string | null
  /** Family name. */
  last_name: string | null
  /** Optional nickname (e.g. "Ni-Ni"). */
  nickname: string | null
  /** The *current* photo. Roster Slots freeze their own copy at save. */
  photo_url: string | null
  league: LeagueId
  created_at: string
  updated_at: string
  /** Soft-delete marker; archived players leave pickers but keep their history. */
  archived_at: string | null
}

/**
 * A row from the `player_roster_history` view — one Roster Slot that references
 * a player. `photo_url` here is the slot's *frozen* copy, not the player's
 * current photo.
 */
export type PlayerHistoryRow = {
  roster_id: string
  roster_title: string
  league: LeagueId
  division: string | null
  match_type: string
  opponent: string | null
  match_date: string | null
  roster_created_at: string
  roster_updated_at: string
  player_id: string
  /** Jersey number as a string key ("1".."15", "16"+). */
  jersey: string
  player_name: string | null
  /** Position label (stored as `label` on the slot). */
  position: string | null
  /** Leadership mark (C / VC) when present. */
  title: string | null
  photo_url: string | null
}
