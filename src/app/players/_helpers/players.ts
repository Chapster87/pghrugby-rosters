import { supabase } from "@/utils/supabase"

import type { CloudRosterState } from "../../roster/_static/cloud-roster"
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

/** Operator edit of the player's own fields (name / current photo). */
export async function updatePlayer(
  id: string,
  patch: { display_name?: string; photo_url?: string | null }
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
