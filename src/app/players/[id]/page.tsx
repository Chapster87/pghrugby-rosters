import type { Metadata } from "next"
import PlayerProfileShell from "./_components/player-profile/index"

export const metadata: Metadata = {
  title: "Player",
}

/**
 * Open surface for `/players/<uuid>/` profile links.
 *
 * Statically exported as a single template (the nil UUID sentinel); DreamHost
 * rewrites every unknown player path onto it (see public/.htaccess). The client
 * shell reads the real id from the live URL, so no build-time enumeration of
 * player ids is needed.
 */
export function generateStaticParams() {
  return [{ id: "00000000-0000-0000-0000-000000000000" }]
}

export default function PlayerPage() {
  return <PlayerProfileShell />
}
