import { supabase } from "@/utils/supabase"

import type { PlayerLibrary } from "../../roster/new/_static/builder-types"
import type {
  CloudRosterState,
  LeagueId,
} from "../../roster/_static/cloud-roster"
import type {
  LegacyPlayerName,
  PlayerAlias,
  PlayerHistoryRow,
  PlayerRow,
} from "../_static/player"

function postgrestError(
  error: { message?: string } | null,
  fallback: string
): Error {
  return new Error(error?.message || fallback)
}

/** Load one player by id (anon/auth SELECT per the Reviewer read policy). */
export async function fetchPlayer(id: string): Promise<PlayerRow | null> {
  const { data, error } = await supabase
    .from("players")
    .select("*")
    .eq("id", id)
    .maybeSingle()
  if (error) throw postgrestError(error, "Could not load this player.")
  return (data as PlayerRow | null) ?? null
}

/**
 * Every Roster Slot that references this player, newest match first.
 * Reads the `player_roster_history` view (security_invoker, so RLS applies).
 */
export async function fetchPlayerHistory(
  id: string
): Promise<PlayerHistoryRow[]> {
  const { data, error } = await supabase
    .from("player_roster_history")
    .select("*")
    .eq("player_id", id)
    .order("match_date", { ascending: false, nullsFirst: false })
  if (error)
    throw postgrestError(error, "Could not load this player's history.")
  return (data as PlayerHistoryRow[] | null) ?? []
}

/** Every player in the registry, for the migration review surface. */
export async function fetchAllPlayers(): Promise<PlayerRow[]> {
  const { data, error } = await supabase
    .from("players")
    .select("*")
    .order("league")
    .order("display_name")
  if (error) throw postgrestError(error, "Could not load players.")
  return (data as PlayerRow[] | null) ?? []
}

/**
 * Every legacy/alternate name string that resolves to a player. Lets the review
 * surface and the backfill map both name forms to one player.
 */
export async function fetchPlayerAliases(): Promise<PlayerAlias[]> {
  const { data, error } = await supabase
    .from("player_aliases")
    .select("player_id, league, alias_name")
  if (error) throw postgrestError(error, "Could not load player aliases.")
  return (data as PlayerAlias[] | null) ?? []
}

/**
 * Distinct player names found in saved Roster slots, with usage counts.
 * Reads the `legacy_player_names` view (authenticated only).
 */
export async function fetchLegacyPlayerNames(): Promise<LegacyPlayerName[]> {
  const { data, error } = await supabase
    .from("legacy_player_names")
    .select("*")
    .order("league")
    .order("player_name")
  if (error) throw postgrestError(error, "Could not load legacy player names.")
  return (data as LegacyPlayerName[] | null) ?? []
}

/** Every player in one League, ordered by display name. */
export async function fetchPlayersForLeague(
  league: LeagueId
): Promise<PlayerRow[]> {
  const { data, error } = await supabase
    .from("players")
    .select("*")
    .eq("league", league)
    .order("display_name")
  if (error) throw postgrestError(error, "Could not load players.")
  return (data as PlayerRow[] | null) ?? []
}

/**
 * The registry as the builder's name → photo map (archived players excluded).
 * Players without a photo map to "", so they still appear in the slot picker
 * and fall back to the club crest on the graphic.
 */
export async function fetchPlayersAsLibrary(
  league: LeagueId
): Promise<PlayerLibrary> {
  const players = await fetchPlayersForLeague(league)
  const library: PlayerLibrary = {}
  for (const player of players) {
    if (player.archived_at) continue
    library[player.display_name] = player.photo_url ?? ""
  }
  return library
}

/**
 * The registry as both the builder's name → photo map and a name → id map, so
 * a Roster Slot can carry its player link alongside the frozen photo.
 */
export async function fetchPlayerRegistry(league: LeagueId): Promise<{
  library: PlayerLibrary
  idsByName: Record<string, string>
}> {
  const players = await fetchPlayersForLeague(league)
  const library: PlayerLibrary = {}
  const idsByName: Record<string, string> = {}
  for (const player of players) {
    if (player.archived_at) continue
    library[player.display_name] = player.photo_url ?? ""
    idsByName[player.display_name] = player.id
  }
  return { library, idsByName }
}

/**
 * Split a display name into first/last. Initial forms ("A. Deroy") leave
 * first_name null; single tokens ("Zim") become the last name.
 */
export function parseDisplayName(name: string): {
  first_name: string | null
  last_name: string | null
} {
  const trimmed = name.trim()
  if (!trimmed) return { first_name: null, last_name: null }
  const spaceIndex = trimmed.indexOf(" ")
  if (spaceIndex === -1) return { first_name: null, last_name: trimmed }
  const first = trimmed.slice(0, spaceIndex)
  const last = trimmed.slice(spaceIndex + 1).trim()
  if (/^[A-Za-z]\.$/.test(first)) return { first_name: null, last_name: last }
  return { first_name: first, last_name: last }
}

/**
 * Display name for a player: `F. Last` when both parts are known, otherwise
 * the fallback (the current display name). Multi-initial first names (`C.J.`)
 * keep the fallback so the extra initial is not lost.
 */
export function deriveDisplayName(
  first: string | null | undefined,
  last: string | null | undefined,
  fallback: string
): string {
  const f = (first ?? "").trim()
  const l = (last ?? "").trim()
  if (!f || !l) return fallback
  if (f.includes(".")) return fallback
  return `${f.charAt(0).toUpperCase()}. ${l}`
}

/** Add a player to the registry. */
export async function createPlayer(input: {
  display_name: string
  league: LeagueId
  photo_url?: string | null
}): Promise<PlayerRow> {
  const displayName = input.display_name.trim()
  const { first_name, last_name } = parseDisplayName(displayName)
  const { data, error } = await supabase
    .from("players")
    .insert({
      display_name: deriveDisplayName(first_name, last_name, displayName),
      first_name,
      last_name,
      photo_url: input.photo_url ?? null,
      league: input.league,
    })
    .select("*")
    .single()
  if (error) throw postgrestError(error, "Could not add this player.")
  return data as PlayerRow
}

/** Rename a player, re-deriving first/last and the display form. */
export async function renamePlayer(
  id: string,
  displayName: string
): Promise<void> {
  const trimmed = displayName.trim()
  const { first_name, last_name } = parseDisplayName(trimmed)
  const { error } = await supabase
    .from("players")
    .update({
      display_name: deriveDisplayName(first_name, last_name, trimmed),
      first_name,
      last_name,
    })
    .eq("id", id)
  if (error) throw postgrestError(error, "Could not rename this player.")
}

/** Operator edit of the player's own fields (name / current photo). */
export async function updatePlayer(
  id: string,
  patch: {
    display_name?: string
    photo_url?: string | null
    nickname?: string | null
    first_name?: string | null
    last_name?: string | null
  }
): Promise<void> {
  const { error } = await supabase.from("players").update(patch).eq("id", id)
  if (error) throw postgrestError(error, "Could not update this player.")
}

/** Soft-delete: leaves pickers, keeps roster history reachable. */
export async function archivePlayer(id: string): Promise<void> {
  const { error } = await supabase
    .from("players")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", id)
  if (error) throw postgrestError(error, "Could not archive this player.")
}

/**
 * Pull the player's current photo onto one frozen Roster Slot.
 *
 * Deliberately a read-modify-write of the whole `state` jsonb: PostgREST has no
 * partial jsonb update, and this is an explicit, confirmed, single-slot action.
 * The slot's `player_name` and every other field are preserved.
 */
export async function resyncSlotPhoto(
  rosterId: string,
  jersey: string,
  photoUrl: string
): Promise<void> {
  const { data, error } = await supabase
    .from("roster_drafts")
    .select("state")
    .eq("id", rosterId)
    .maybeSingle()
  if (error) throw postgrestError(error, "Could not load that Roster.")
  if (!data?.state) throw new Error("That Roster has no saved state.")

  const state = data.state as CloudRosterState
  const slot = state.roster?.[jersey]
  if (!slot) throw new Error("That Roster Slot no longer exists.")

  const nextState: CloudRosterState = {
    ...state,
    roster: {
      ...state.roster,
      [jersey]: { ...slot, photo_url: photoUrl },
    },
  }

  const { error: updateError } = await supabase
    .from("roster_drafts")
    .update({ state: nextState })
    .eq("id", rosterId)
  if (updateError) {
    throw postgrestError(updateError, "Could not update that Roster Slot.")
  }
}
