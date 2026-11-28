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

/**
 * A legacy/alternate name string that resolves to a player. One row per name
 * form seen in saved Rosters (e.g. both "Jasmine Arment" and "J. Arment").
 */
export type PlayerAlias = {
  player_id: string
  league: LeagueId
  alias_name: string
}

/**
 * A distinct player name found in saved Roster slots (the `legacy_player_names`
 * view). Used by the migration review surface to compare legacy names against
 * the seeded `players` rows.
 */
export type LegacyPlayerName = {
  league: LeagueId
  player_name: string
  slot_rows: number
  roster_count: number
  latest_match: string | null
  sample_photo_url: string | null
}
