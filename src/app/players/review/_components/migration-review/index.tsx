"use client"

import { useEffect, useMemo, useState } from "react"

import Link from "@/components/link"
import { useAuth } from "@/hooks/use-auth"

import { formatAutoTitleDate } from "../../../../roster/_helpers/cloud-roster"
import { LEAGUE_LABEL } from "../../../../roster/_static/cloud-roster"

import {
  fetchAllPlayers,
  fetchLegacyPlayerNames,
  fetchPlayerAliases,
} from "../../../_helpers/players"
import type {
  LegacyPlayerName,
  PlayerAlias,
  PlayerRow,
} from "../../../_static/player"

import s from "./styles.module.css"

type Resolution = {
  player: PlayerRow | null
  /** Matched only when case is ignored — worth a human look. */
  caseMismatch: boolean
}

type LeagueFilter = "all" | "mens" | "womens"

/**
 * Read-only migration review: every legacy player name beside the player it
 * resolves to. Nothing here writes — the backfill is a separate, gated step.
 */
export default function MigrationReview() {
  const { user, loading: authLoading } = useAuth()

  const [players, setPlayers] = useState<PlayerRow[]>([])
  const [legacy, setLegacy] = useState<LegacyPlayerName[]>([])
  const [aliases, setAliases] = useState<PlayerAlias[]>([])
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading")
  const [error, setError] = useState<string | null>(null)

  const [query, setQuery] = useState("")
  const [league, setLeague] = useState<LeagueFilter>("all")

  useEffect(() => {
    if (!user) return
    let active = true
    Promise.all([
      fetchAllPlayers(),
      fetchLegacyPlayerNames(),
      fetchPlayerAliases(),
    ])
      .then(([allPlayers, allLegacy, allAliases]) => {
        if (!active) return
        setPlayers(allPlayers)
        setLegacy(allLegacy)
        setAliases(allAliases)
        setStatus("ready")
      })
      .catch((caught: unknown) => {
        if (!active) return
        setError(
          caught instanceof Error
            ? caught.message
            : "Could not load the review."
        )
        setStatus("error")
      })
    return () => {
      active = false
    }
  }, [user])

  const { aliasMap, lowerAliasMap, playerById } = useMemo(() => {
    const byId = new Map<string, PlayerRow>()
    for (const player of players) byId.set(player.id, player)
    const exact = new Map<string, string>()
    const lower = new Map<string, string>()
    for (const alias of aliases) {
      exact.set(`${alias.league}::${alias.alias_name}`, alias.player_id)
      lower.set(
        `${alias.league}::${alias.alias_name.toLowerCase()}`,
        alias.player_id
      )
    }
    return { aliasMap: exact, lowerAliasMap: lower, playerById: byId }
  }, [players, aliases])

  function resolve(row: LegacyPlayerName): Resolution {
    const exactId = aliasMap.get(`${row.league}::${row.player_name}`)
    if (exactId) {
      return { player: playerById.get(exactId) ?? null, caseMismatch: false }
    }
    const looseId = lowerAliasMap.get(
      `${row.league}::${row.player_name.toLowerCase()}`
    )
    if (looseId) {
      return { player: playerById.get(looseId) ?? null, caseMismatch: true }
    }
    return { player: null, caseMismatch: false }
  }

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return legacy
      .filter((row) => league === "all" || row.league === league)
      .filter((row) => !q || row.player_name.toLowerCase().includes(q))
      .map((row) => ({ row, resolution: resolve(row) }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legacy, league, query, aliasMap, lowerAliasMap, playerById])

  const summary = useMemo(() => {
    let matched = 0
    let unmatched = 0
    let caseMismatch = 0
    let noPhoto = 0
    for (const row of legacy) {
      const { player, caseMismatch: mismatch } = resolve(row)
      if (!player) unmatched += 1
      else {
        matched += 1
        if (mismatch) caseMismatch += 1
        if (!player.photo_url) noPhoto += 1
      }
    }
    return { total: legacy.length, matched, unmatched, caseMismatch, noPhoto }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legacy, aliasMap, lowerAliasMap, playerById])

  const unreferenced = useMemo(() => {
    const referenced = new Set<string>()
    for (const row of legacy) {
      const id = aliasMap.get(`${row.league}::${row.player_name}`)
      if (id) referenced.add(id)
    }
    return players.filter((player) => !referenced.has(player.id))
  }, [players, legacy, aliasMap])

  if (authLoading) {
    return (
      <div className={s.page}>
        <div className={s.panel} role="status" aria-busy="true">
          <p className={s.stateBody}>Loading…</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className={s.page}>
        <div className={s.panel}>
          <p className={s.stateTitle}>Operators only</p>
          <p className={s.stateBody}>
            The migration review compares legacy player names against the
            registry, so it needs an Operator session.
          </p>
          <Link href="/sign-in/?returnTo=/players/review/" buttonStyle>
            Sign in
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className={s.page}>
      <header className={s.header}>
        <p className={s.eyebrow}>Migration review</p>
        <h1 className={s.title}>Player names → players</h1>
        <p className={s.lede}>
          Every player name found in saved Roster slots, beside the player it
          resolves to. Read-only — no Roster has been changed. The backfill runs
          only after this mapping is signed off.
        </p>
      </header>

      {status === "error" ? (
        <p className={s.error} role="alert">
          {error}
        </p>
      ) : null}

      <dl className={s.summary}>
        <div className={s.summaryItem}>
          <dt className={s.summaryLabel}>Legacy names</dt>
          <dd className={s.summaryValue}>{summary.total}</dd>
        </div>
        <div className={s.summaryItem}>
          <dt className={s.summaryLabel}>Matched</dt>
          <dd className={`${s.summaryValue} ${s.ok}`}>{summary.matched}</dd>
        </div>
        <div className={s.summaryItem}>
          <dt className={s.summaryLabel}>Unmatched</dt>
          <dd
            className={`${s.summaryValue} ${summary.unmatched ? s.bad : s.ok}`}
          >
            {summary.unmatched}
          </dd>
        </div>
        <div className={s.summaryItem}>
          <dt className={s.summaryLabel}>Case differs</dt>
          <dd
            className={`${s.summaryValue} ${summary.caseMismatch ? s.warn : s.ok}`}
          >
            {summary.caseMismatch}
          </dd>
        </div>
        <div className={s.summaryItem}>
          <dt className={s.summaryLabel}>Matched, no photo</dt>
          <dd className={s.summaryValue}>{summary.noPhoto}</dd>
        </div>
      </dl>

      <div className={s.toolbar}>
        <input
          type="search"
          className={s.search}
          placeholder="Filter by name…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className={s.leagueFilter} role="group" aria-label="League filter">
          {(["all", "mens", "womens"] as LeagueFilter[]).map((value) => (
            <button
              key={value}
              type="button"
              className={`${s.filterBtn}${league === value ? ` ${s.filterBtnActive}` : ""}`}
              onClick={() => setLeague(value)}
            >
              {value === "all" ? "All" : LEAGUE_LABEL[value]}
            </button>
          ))}
        </div>
      </div>

      <div className={s.tableWrap}>
        <table className={s.table}>
          <thead>
            <tr>
              <th className={s.th}>Legacy name</th>
              <th className={s.th}>League</th>
              <th className={s.thNum}>Rosters</th>
              <th className={s.th}>Latest</th>
              <th className={s.th}>Resolves to</th>
              <th className={s.th}>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ row, resolution }) => (
              <tr key={`${row.league}-${row.player_name}`} className={s.tr}>
                <td className={s.td}>{row.player_name}</td>
                <td className={s.td}>{LEAGUE_LABEL[row.league]}</td>
                <td className={s.tdNum}>{row.roster_count}</td>
                <td className={s.td}>
                  {row.latest_match
                    ? formatAutoTitleDate(row.latest_match)
                    : "—"}
                </td>
                <td className={s.td}>
                  {resolution.player ? (
                    <Link
                      href={`/players/${resolution.player.id}/`}
                      className={s.playerLink}
                    >
                      {resolution.player.display_name}
                    </Link>
                  ) : (
                    <span className={s.muted}>—</span>
                  )}
                </td>
                <td className={s.td}>
                  {!resolution.player ? (
                    <span className={`${s.badge} ${s.badgeBad}`}>
                      Unmatched
                    </span>
                  ) : resolution.caseMismatch ? (
                    <span className={`${s.badge} ${s.badgeWarn}`}>
                      Case differs
                    </span>
                  ) : !resolution.player.photo_url ? (
                    <span className={`${s.badge} ${s.badgeMuted}`}>
                      No photo
                    </span>
                  ) : (
                    <span className={`${s.badge} ${s.badgeOk}`}>Matched</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {rows.length === 0 ? (
          <p className={s.empty}>No names match that filter.</p>
        ) : null}
      </div>

      {unreferenced.length > 0 ? (
        <section className={s.unreferenced}>
          <h2 className={s.sectionTitle}>
            In the registry, not in any Roster ({unreferenced.length})
          </h2>
          <p className={s.sectionNote}>
            Seeded from the Player Library but never placed on a saved Roster.
          </p>
          <ul className={s.chips}>
            {unreferenced.map((player) => (
              <li key={player.id}>
                <Link href={`/players/${player.id}/`} className={s.chip}>
                  {player.display_name}
                  <span className={s.chipLeague}>
                    {LEAGUE_LABEL[player.league]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
