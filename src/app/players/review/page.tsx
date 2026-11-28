import type { Metadata } from "next"
import MigrationReview from "./_components/migration-review/index"

export const metadata: Metadata = {
  title: "Player migration review",
}

/**
 * Operator-only review surface for the player migration (#44).
 *
 * Compares every legacy player name found in saved Roster slots against the
 * seeded `players` rows, so the mapping can be eyeballed before any Roster is
 * backfilled. Read-only: nothing here mutates a Roster.
 */
export default function PlayerReviewPage() {
  return <MigrationReview />
}
