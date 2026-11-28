"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Image from "next/image"
import { usePathname } from "next/navigation"

import Button from "@/components/button"
import Link from "@/components/link"
import { useAuth } from "@/hooks/use-auth"

import { useCloudinaryWidget } from "../../../../roster/new/hooks/use-cloudinary-widget"
import { toEmbeddableImageUrl } from "../../../../roster/new/_helpers/image-url"
import { formatAutoTitleDate } from "../../../../roster/_helpers/cloud-roster"
import { LEAGUE_LABEL } from "../../../../roster/_static/cloud-roster"

import {
  archivePlayer,
  deriveDisplayName,
  fetchPlayer,
  fetchPlayerHistory,
  resyncSlotPhoto,
  updatePlayer,
} from "../../../_helpers/players"
import type { PlayerHistoryRow, PlayerRow } from "../../../_static/player"

import s from "./styles.module.css"

/** Matches Postgres `uuid` values by shape; the nil-UUID sentinel passes too. */
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Status = "loading" | "found" | "missing"

/**
 * Player profile at `/players/<uuid>/`.
 *
 * Operators get the editing surface (rename, replace photo, archive, per-slot
 * re-sync); Reviewers get the same page read-only. History comes from the
 * `player_roster_history` view, which is anon-readable.
 */
export default function PlayerProfileShell() {
  const pathname = usePathname()
  const id = pathname.split("/").filter(Boolean).pop() ?? ""
  const valid = UUID_PATTERN.test(id)
  const { user, loading: authLoading } = useAuth()

  const [status, setStatus] = useState<Status>("loading")
  const [player, setPlayer] = useState<PlayerRow | null>(null)
  const [history, setHistory] = useState<PlayerHistoryRow[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const [pasteUrl, setPasteUrl] = useState("")
  const [busy, setBusy] = useState<string | null>(null)

  const cloudinary = useCloudinaryWidget()

  useEffect(() => {
    if (!valid) return
    let active = true
    Promise.all([fetchPlayer(id), fetchPlayerHistory(id)])
      .then(([found, rows]) => {
        if (!active) return
        if (found) {
          setPlayer(found)
          setHistory(rows)
          setStatus("found")
        } else {
          setStatus("missing")
        }
      })
      .catch((error: unknown) => {
        if (!active) return
        setLoadError(
          error instanceof Error ? error.message : "Could not load this player."
        )
        setStatus("missing")
      })
    return () => {
      active = false
    }
  }, [id, valid])

  const isOperator = Boolean(user)

  const aggregates = useMemo(() => {
    if (history.length === 0) return null
    const dates = history
      .map((row) => row.match_date)
      .filter((date): date is string => Boolean(date))
      .sort()
    const counts = new Map<string, number>()
    for (const row of history) {
      const position = row.position?.trim()
      if (position) counts.set(position, (counts.get(position) ?? 0) + 1)
    }
    const mostCommon =
      [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ""
    return {
      appearances: history.length,
      first: dates[0] ?? "",
      last: dates[dates.length - 1] ?? "",
      mostCommon,
    }
  }, [history])

  const runAction = useCallback(
    async (key: string, task: () => Promise<void>) => {
      setBusy(key)
      setActionError(null)
      try {
        await task()
      } catch (error) {
        setActionError(
          error instanceof Error ? error.message : "Something went wrong."
        )
      } finally {
        setBusy(null)
      }
    },
    []
  )

  async function commitFirstLast(first: string, last: string) {
    const current = player
    if (!current) return
    const f = first.trim()
    const l = last.trim()
    if (f === (current.first_name ?? "") && l === (current.last_name ?? "")) {
      return
    }
    const display = deriveDisplayName(f, l, current.display_name)
    await runAction("name", async () => {
      await updatePlayer(current.id, {
        first_name: f || null,
        last_name: l || null,
        display_name: display,
      })
      const refreshed = await fetchPlayer(current.id)
      if (refreshed) setPlayer(refreshed)
    })
  }

  async function commitNickname(value: string) {
    const current = player
    if (!current) return
    const next = value.trim()
    if (next === (current.nickname ?? "")) return
    await runAction("nickname", async () => {
      await updatePlayer(current.id, { nickname: next || null })
      const refreshed = await fetchPlayer(current.id)
      if (refreshed) setPlayer(refreshed)
    })
  }

  async function handlePickPhoto() {
    const current = player
    if (!current) return
    const assets = await cloudinary.pick({
      surface: "playerPhoto",
      league: current.league,
    })
    const asset = assets[0]
    if (!asset) return
    await runAction("photo", async () => {
      await updatePlayer(current.id, { photo_url: asset.secureUrl })
      setPlayer({ ...current, photo_url: asset.secureUrl })
    })
  }

  async function handleUploadPhoto() {
    const current = player
    if (!current) return
    const asset = await cloudinary.upload({
      surface: "playerPhoto",
      league: current.league,
    })
    if (!asset) return
    await runAction("photo", async () => {
      await updatePlayer(current.id, { photo_url: asset.secureUrl })
      setPlayer({ ...current, photo_url: asset.secureUrl })
    })
  }

  async function handlePastePhoto() {
    const current = player
    if (!current) return
    const url = toEmbeddableImageUrl(pasteUrl)
    if (!url) return
    await runAction("paste", async () => {
      await updatePlayer(current.id, { photo_url: url })
      setPlayer({ ...current, photo_url: url })
      setPasteUrl("")
    })
  }

  async function handleArchive() {
    const current = player
    if (!current) return
    const confirmed = window.confirm(
      "Archive this player? They leave the pickers, but their Roster history stays."
    )
    if (!confirmed) return
    await runAction("archive", async () => {
      await archivePlayer(current.id)
      setPlayer({ ...current, archived_at: new Date().toISOString() })
    })
  }

  async function handleResync(row: PlayerHistoryRow) {
    const currentPhoto = player?.photo_url
    if (!player || !currentPhoto) return
    const confirmed = window.confirm(
      `Use ${player.display_name}'s current photo on "${row.roster_title}"? This changes a saved Roster.`
    )
    if (!confirmed) return
    await runAction(`resync-${row.roster_id}-${row.jersey}`, async () => {
      await resyncSlotPhoto(row.roster_id, row.jersey, currentPhoto)
      setHistory((prev) =>
        prev.map((entry) =>
          entry.roster_id === row.roster_id && entry.jersey === row.jersey
            ? { ...entry, photo_url: currentPhoto }
            : entry
        )
      )
    })
  }

  const loading = status === "loading" || (status === "found" && authLoading)
  const notFound = !valid || status === "missing"

  return (
    <div className={s.page}>
      {loading ? (
        <div className={s.panel} role="status" aria-busy="true">
          <div className={s.loadingPulse} aria-hidden="true" />
          <p className={s.stateBody}>Loading player…</p>
        </div>
      ) : notFound || !player ? (
        <div className={s.panel}>
          <p className={s.stateTitle}>
            {loadError ? "Couldn't load this player" : "Player not found"}
          </p>
          <p className={s.stateBody}>
            {loadError ??
              "This link isn't a player profile. Check the address or head back to your Rosters list."}
          </p>
          <Link href="/" buttonStyle>
            Back to Rosters
          </Link>
        </div>
      ) : (
        <>
          <div className={s.strip}>
            <div className={s.stripLeft}>
              <Link href="/" className={s.backLink}>
                ← Rosters
              </Link>
              <span className={s.divider} aria-hidden="true" />
              <h2 className={s.title}>{player.display_name}</h2>
            </div>
            <div className={s.stripRight}>
              {isOperator ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="small"
                  onClick={handleArchive}
                  disabled={busy !== null || Boolean(player.archived_at)}
                >
                  {player.archived_at
                    ? "Archived"
                    : busy === "archive"
                      ? "Archiving…"
                      : "Archive"}
                </Button>
              ) : null}
            </div>
          </div>

          {actionError ? (
            <p className={s.error} role="alert">
              {actionError}
            </p>
          ) : null}

          <section className={s.card}>
            <div className={s.photoColumn}>
              <div className={s.photoWrap}>
                {player.photo_url ? (
                  <Image
                    src={player.photo_url}
                    alt=""
                    fill
                    className={s.photo}
                    sizes="160px"
                  />
                ) : (
                  <span className={s.photoFallback} aria-hidden="true">
                    {player.display_name.charAt(0).toUpperCase()}
                  </span>
                )}
              </div>

              {isOperator ? (
                <div className={s.photoActions}>
                  <Button
                    type="button"
                    size="small"
                    onClick={handlePickPhoto}
                    isLoading={cloudinary.status === "loading"}
                    disabled={!cloudinary.configured || busy !== null}
                  >
                    Choose from library
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="small"
                    onClick={handleUploadPhoto}
                    disabled={!cloudinary.configured || busy !== null}
                  >
                    Upload new
                  </Button>
                  <div className={s.pasteRow}>
                    <input
                      type="text"
                      className={s.pasteInput}
                      placeholder="…or paste an image URL"
                      value={pasteUrl}
                      onChange={(event) => setPasteUrl(event.target.value)}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="small"
                      onClick={handlePastePhoto}
                      disabled={!pasteUrl.trim() || busy !== null}
                    >
                      Use URL
                    </Button>
                  </div>
                  {!cloudinary.configured ? (
                    <p className={s.hint}>
                      Cloudinary isn&apos;t configured — paste a URL instead.
                    </p>
                  ) : null}
                  {cloudinary.error ? (
                    <p className={s.error}>{cloudinary.error}</p>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className={s.identity}>
              <span className={s.leagueBadge}>
                {LEAGUE_LABEL[player.league]}
              </span>

              {isOperator ? (
                <>
                  <div className={s.nameRow}>
                    <label className={s.field}>
                      <span className={s.fieldLabel}>First name</span>
                      <input
                        key={`first-${player.id}-${player.first_name ?? ""}`}
                        type="text"
                        className={s.nameInput}
                        placeholder="First"
                        defaultValue={player.first_name ?? ""}
                        onBlur={(event) => {
                          void commitFirstLast(
                            event.currentTarget.value,
                            player.last_name ?? ""
                          )
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault()
                            event.currentTarget.blur()
                          }
                        }}
                      />
                    </label>
                    <label className={s.field}>
                      <span className={s.fieldLabel}>Last name</span>
                      <input
                        key={`last-${player.id}-${player.last_name ?? ""}`}
                        type="text"
                        className={s.nameInput}
                        placeholder="Last"
                        defaultValue={player.last_name ?? ""}
                        onBlur={(event) => {
                          void commitFirstLast(
                            player.first_name ?? "",
                            event.currentTarget.value
                          )
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault()
                            event.currentTarget.blur()
                          }
                        }}
                      />
                    </label>
                  </div>
                  <div className={s.field}>
                    <span className={s.fieldLabel}>Display name</span>
                    <span className={s.readonlyValue}>
                      {player.display_name || "—"}
                    </span>
                  </div>
                  <label className={s.field}>
                    <span className={s.fieldLabel}>Nickname</span>
                    <input
                      key={`nickname-${player.id}`}
                      type="text"
                      className={s.nicknameInput}
                      placeholder="Optional"
                      defaultValue={player.nickname ?? ""}
                      onBlur={(event) => {
                        void commitNickname(event.currentTarget.value)
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault()
                          event.currentTarget.blur()
                        }
                      }}
                    />
                  </label>
                </>
              ) : (
                <>
                  <h1 className={s.name}>{player.display_name}</h1>
                  {player.nickname ? (
                    <span className={s.nickname}>“{player.nickname}”</span>
                  ) : null}
                </>
              )}

              {player.archived_at ? (
                <span className={s.archived}>Archived</span>
              ) : null}
            </div>

            {aggregates ? (
              <dl className={s.stats}>
                <div className={s.stat}>
                  <dt className={s.statLabel}>Appearances</dt>
                  <dd className={s.statValue}>{aggregates.appearances}</dd>
                </div>
                <div className={s.stat}>
                  <dt className={s.statLabel}>First</dt>
                  <dd className={s.statValue}>
                    {aggregates.first
                      ? formatAutoTitleDate(aggregates.first)
                      : "—"}
                  </dd>
                </div>
                <div className={s.stat}>
                  <dt className={s.statLabel}>Last</dt>
                  <dd className={s.statValue}>
                    {aggregates.last
                      ? formatAutoTitleDate(aggregates.last)
                      : "—"}
                  </dd>
                </div>
                <div className={s.stat}>
                  <dt className={s.statLabel}>Most played</dt>
                  <dd className={s.statValue}>
                    {aggregates.mostCommon || "—"}
                  </dd>
                </div>
              </dl>
            ) : null}
          </section>

          <section className={s.history}>
            <h3 className={s.historyTitle}>Roster history</h3>
            {history.length === 0 ? (
              <p className={s.empty}>
                No Rosters yet. Pick this player from the Squad tab to place
                them.
              </p>
            ) : (
              <ul className={s.historyList}>
                {history.map((row) => (
                  <li
                    key={`${row.roster_id}-${row.jersey}`}
                    className={s.historyRow}
                  >
                    <span className={s.historyThumb}>
                      {row.photo_url ? (
                        <Image
                          src={row.photo_url}
                          alt=""
                          fill
                          className={s.historyThumbImg}
                          sizes="40px"
                        />
                      ) : null}
                    </span>
                    <div className={s.historyMain}>
                      <Link
                        href={`/roster/${row.roster_id}/`}
                        className={s.historyLink}
                      >
                        {row.roster_title}
                      </Link>
                      <span className={s.historyMeta}>
                        {[
                          row.match_date
                            ? formatAutoTitleDate(row.match_date)
                            : "",
                          row.opponent ?? "",
                          row.division ?? "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                    <span className={s.historyPosition}>
                      {row.position || "—"}
                      {row.title ? (
                        <span className={s.historyTitleMark}>
                          {" "}
                          ({row.title})
                        </span>
                      ) : null}
                    </span>
                    <span className={s.historyJersey}>#{row.jersey}</span>
                    {isOperator &&
                    player.photo_url &&
                    row.photo_url !== player.photo_url ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="small"
                        onClick={() => {
                          void handleResync(row)
                        }}
                        disabled={busy !== null}
                      >
                        {busy === `resync-${row.roster_id}-${row.jersey}`
                          ? "Syncing…"
                          : "Use current photo"}
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}
