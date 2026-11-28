import type { GraphicFormatId } from "./graphic-formats"
import type { LeagueId, MatchTypeId } from "../../_static/cloud-roster"

export type Venue = "Home" | "Away"

export type { MatchTypeId }

/** Match Details shown on the graphic header. */
export type MatchDetails = {
  /** Men's | Women's — required before any cloud Save ("" = not chosen). */
  league: LeagueId | ""
  /** Kind of fixture; default League. Distinct from the League field. */
  matchType: MatchTypeId
  opponent: string
  matchDate: string
  kickoff: string
  /** Optional free-text timezone for the kickoff (e.g. ET). */
  timezone: string
  venue: Venue
  /** Optional free-text level/flight within a League (distinguishes same-day games). */
  division: string
  /** Venue/field name shown above the street address on the graphic. */
  locationName: string
  address: string
  /** Second address line (rendered below Address on the graphic). */
  address2: string
}

/** Operator-entered values for one Roster Slot. */
export type RosterSlotValue = {
  /** Player display name; empty means unfilled. */
  name: string
  /**
   * Optional leadership mark shown next to the name on the graphic
   * (e.g. C = captain, VC = vice-captain). Kept off the library name.
   */
  title: string
  /** Position label (defaults from rugby numbering; Operator may edit). */
  position: string
  /**
   * Photo URL frozen onto this Roster Slot (usually from the Player Library at
   * pick/Save time). Survives library deletes/renames so past Rosters stay put.
   */
  photoUrl: string
  /**
   * Stable player id this slot is linked to (from the players registry).
   * Preserved across saves so the link survives edits; empty when unlinked.
   */
  playerId?: string
}

/**
 * In-progress Match Details + Roster Slot names/positions.
 * Persisted between sessions; Club Logo / Player Library / Sponsors are separate.
 */
export type Draft = MatchDetails & {
  slots: Record<number, RosterSlotValue>
}

/** Player display name → photo URL map. */
export type PlayerLibrary = Record<string, string>

/** Fixed sponsor logo slots (data URLs or empty strings). */
export type Sponsors = string[]

export const SPONSOR_SLOT_COUNT = 6

export type BuilderState = {
  draft: Draft
  playerLibrary: PlayerLibrary
  /** Display name → player id for the active League (registry-backed). */
  playerIdsByName: Record<string, string>
  sponsors: Sponsors
  /** False = sponsors follow league defaults; true = custom set. */
  sponsorsIsCustom: boolean
  /** Club Logo data URL (browser-local) or Drive-converted URL, or null for the crest. */
  clubLogo: string | null
  /** Background Image URL (Drive-converted), or null for the default. */
  backgroundImage: string | null
  /** False = background follows the shared app default; true = custom. */
  backgroundIsCustom: boolean
  activeFormat: GraphicFormatId
}
