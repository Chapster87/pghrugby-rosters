"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Image from "next/image"

import Button from "@/components/button"
import Link from "@/components/link"

import type { PlayerLibrary } from "../../_static/builder-types"
import { LEAGUE_LABEL, type LeagueId } from "../../../_static/cloud-roster"
import { useCloudinaryWidget } from "../../hooks/use-cloudinary-widget"
import { toEmbeddableImageUrl } from "../../_helpers/image-url"
import {
  archivePlayer,
  createPlayer,
  fetchPlayersForLeague,
  renamePlayer,
  updatePlayer,
} from "../../../../players/_helpers/players"
import type { PlayerRow } from "../../../../players/_static/player"

import s from "./styles.module.css"

type PlayerRegistryPanelProps = {
  /** Active Roster League — the registry is split per League. */
  league: LeagueId | ""
  /** Push the derived name → photo map and name → id map into the builder. */
  onLibraryChange: (
    library: PlayerLibrary,
    idsByName: Record<string, string>
  ) => void
}

/**
 * Player registry (variant C master–detail), backed by the `players` table.
 *
 * Left: searchable list. Right: one deliberate editing surface — photo, name,
 * nickname, and a link to the full profile. Replaces the old chip-based Player
 * Library panel.
 */
export default function PlayerRegistryPanel({
  league,
  onLibraryChange,
}: PlayerRegistryPanelProps) {
  const [players, setPlayers] = useState<PlayerRow[]>([])
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading")
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const [query, setQuery] = useState("")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pasteUrl, setPasteUrl] = useState("")

  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState("")
  const [busy, setBusy] = useState<string | null>(null)

  const cloudinary = useCloudinaryWidget()

  const syncLibrary = useCallback(
    (rows: PlayerRow[]) => {
      const library: PlayerLibrary = {}
      const idsByName: Record<string, string> = {}
      for (const player of rows) {
        if (player.archived_at) continue
        library[player.display_name] = player.photo_url ?? ""
        idsByName[player.display_name] = player.id
      }
      onLibraryChange(library, idsByName)
    },
    [onLibraryChange]
  )

  const reload = useCallback(
    async (selectId?: string) => {
      if (!league) return
      const rows = await fetchPlayersForLeague(league)
      setPlayers(rows)
      syncLibrary(rows)
      setStatus("ready")
      if (selectId) setSelectedId(selectId)
      return rows
    },
    [league, syncLibrary]
  )

  useEffect(() => {
    if (!league) return
    let active = true
    fetchPlayersForLeague(league)
      .then((rows) => {
        if (!active) return
        setPlayers(rows)
        syncLibrary(rows)
        setStatus("ready")
      })
      .catch((caught: unknown) => {
        if (!active) return
        setError(
          caught instanceof Error ? caught.message : "Could not load players."
        )
        setStatus("error")
      })
    return () => {
      active = false
    }
  }, [league, syncLibrary])

  const selected = players.find((player) => player.id === selectedId) ?? null

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return players
      .filter((player) => !player.archived_at)
      .filter((player) => !q || player.display_name.toLowerCase().includes(q))
  }, [players, query])

  const runAction = useCallback(
    async (key: string, task: () => Promise<void>) => {
      setBusy(key)
      setActionError(null)
      try {
        await task()
      } catch (caught) {
        setActionError(
          caught instanceof Error ? caught.message : "Something went wrong."
        )
      } finally {
        setBusy(null)
      }
    },
    []
  )

  async function handleAdd() {
    if (!league) return
    const name = newName.trim()
    if (!name) return
    await runAction("add", async () => {
      const created = await createPlayer({ display_name: name, league })
      setNewName("")
      setAdding(false)
      await reload(created.id)
    })
  }

  async function commitName(value: string) {
    if (!selected) return
    const next = value.trim()
    if (!next || next === selected.display_name) return
    await runAction("name", async () => {
      await renamePlayer(selected.id, next)
      await reload(selected.id)
    })
  }

  async function commitNickname(value: string) {
    if (!selected) return
    const next = value.trim()
    if (next === (selected.nickname ?? "")) return
    await runAction("nickname", async () => {
      await updatePlayer(selected.id, { nickname: next || null })
      await reload(selected.id)
    })
  }

  async function commitFirstLast(first: string, last: string) {
    if (!selected) return
    const f = first.trim()
    const l = last.trim()
    if (f === (selected.first_name ?? "") && l === (selected.last_name ?? "")) {
      return
    }
    // First/last are the structured source; keep display_name in step.
    const display = [f, l].filter(Boolean).join(" ") || selected.display_name
    await runAction("name", async () => {
      await updatePlayer(selected.id, {
        first_name: f || null,
        last_name: l || null,
        display_name: display,
      })
      await reload(selected.id)
    })
  }

  async function handleReplacePhoto() {
    if (!selected) return
    const asset = await cloudinary.upload({
      surface: "playerPhoto",
      league: selected.league,
    })
    if (!asset) return
    await runAction("photo", async () => {
      await updatePlayer(selected.id, { photo_url: asset.secureUrl })
      await reload(selected.id)
    })
  }

  async function handlePastePhoto() {
    if (!selected) return
    const url = toEmbeddableImageUrl(pasteUrl)
    if (!url) return
    await runAction("paste", async () => {
      await updatePlayer(selected.id, { photo_url: url })
      setPasteUrl("")
      await reload(selected.id)
    })
  }

  async function handleArchive() {
    if (!selected) return
    const confirmed = window.confirm(
      `Archive ${selected.display_name}? They leave the picker, but their Roster history stays.`
    )
    if (!confirmed) return
    await runAction("archive", async () => {
      await archivePlayer(selected.id)
      setSelectedId(null)
      await reload()
    })
  }

  if (!league) {
    return (
      <section className={s.section} aria-labelledby="player-registry-heading">
        <h2 id="player-registry-heading" className={s.heading}>
          Player Registry
        </h2>
        <p className={s.empty}>
          Choose a League in Match Details first — the registry is split by
          League.
        </p>
      </section>
    )
  }

  return (
    <section className={s.section} aria-labelledby="player-registry-heading">
      <h2 id="player-registry-heading" className={s.heading}>
        Player Registry · {LEAGUE_LABEL[league]}
      </h2>

      {actionError ? (
        <p className={s.error} role="alert">
          {actionError}
        </p>
      ) : null}

      <div className={s.layout}>
        <aside className={s.master}>
          <div className={s.masterHead}>
            <input
              type="search"
              className={s.search}
              placeholder="Search players…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button
              type="button"
              className={s.addBtn}
              aria-label="Add player"
              onClick={() => setAdding((value) => !value)}
            >
              +
            </button>
          </div>

          {adding ? (
            <form
              className={s.addForm}
              onSubmit={(event) => {
                event.preventDefault()
                void handleAdd()
              }}
            >
              <input
                type="text"
                className={s.addInput}
                placeholder="Player name"
                value={newName}
                autoFocus
                onChange={(event) => setNewName(event.target.value)}
              />
              <button
                type="submit"
                className={s.addConfirm}
                disabled={!newName.trim() || busy !== null}
              >
                {busy === "add" ? "Adding…" : "Add"}
              </button>
            </form>
          ) : null}

          {status === "loading" ? (
            <p className={s.empty}>Loading players…</p>
          ) : status === "error" ? (
            <p className={s.error}>{error}</p>
          ) : visible.length === 0 ? (
            <p className={s.empty}>
              {query.trim() ? "No matches." : "No players yet — add one above."}
            </p>
          ) : (
            <ul className={s.list}>
              {visible.map((player) => (
                <li key={player.id}>
                  <button
                    type="button"
                    className={`${s.listItem}${player.id === selectedId ? ` ${s.listItemActive}` : ""}`}
                    onClick={() => setSelectedId(player.id)}
                  >
                    <span className={s.listThumb}>
                      {player.photo_url ? (
                        <Image
                          src={player.photo_url}
                          alt=""
                          fill
                          className={s.listThumbImg}
                          sizes="26px"
                        />
                      ) : null}
                    </span>
                    <span className={s.listName}>{player.display_name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <div className={s.detail}>
          {selected ? (
            <>
              <div className={s.detailHead}>
                <div className={s.heroWrap}>
                  {selected.photo_url ? (
                    <Image
                      src={selected.photo_url}
                      alt=""
                      fill
                      className={s.hero}
                      sizes="120px"
                    />
                  ) : (
                    <span className={s.heroFallback} aria-hidden="true">
                      {selected.display_name.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>

                <div className={s.detailFields}>
                  <span className={s.leagueBadge}>
                    {LEAGUE_LABEL[selected.league]}
                  </span>
                  <label className={s.field}>
                    <span className={s.fieldLabel}>Display name</span>
                    <input
                      key={`name-${selected.id}-${selected.display_name}`}
                      type="text"
                      className={s.nameInput}
                      defaultValue={selected.display_name}
                      onBlur={(event) => {
                        void commitName(event.currentTarget.value)
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault()
                          event.currentTarget.blur()
                        } else if (event.key === "Escape") {
                          event.currentTarget.value = selected.display_name
                          event.currentTarget.blur()
                        }
                      }}
                    />
                  </label>
                  <div className={s.nameRow}>
                    <label className={s.field}>
                      <span className={s.fieldLabel}>First name</span>
                      <input
                        key={`first-${selected.id}-${selected.first_name ?? ""}`}
                        type="text"
                        className={s.nameInput}
                        placeholder="First"
                        defaultValue={selected.first_name ?? ""}
                        onBlur={(event) => {
                          void commitFirstLast(
                            event.currentTarget.value,
                            selected.last_name ?? ""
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
                        key={`last-${selected.id}-${selected.last_name ?? ""}`}
                        type="text"
                        className={s.nameInput}
                        placeholder="Last"
                        defaultValue={selected.last_name ?? ""}
                        onBlur={(event) => {
                          void commitFirstLast(
                            selected.first_name ?? "",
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
                  <label className={s.field}>
                    <span className={s.fieldLabel}>Nickname</span>
                    <input
                      key={`nickname-${selected.id}`}
                      type="text"
                      className={s.nicknameInput}
                      placeholder="Optional"
                      defaultValue={selected.nickname ?? ""}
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
                </div>
              </div>

              <div className={s.photoActions}>
                <Button
                  type="button"
                  size="small"
                  onClick={handleReplacePhoto}
                  isLoading={cloudinary.status === "loading"}
                  disabled={!cloudinary.configured || busy !== null}
                >
                  Replace photo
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

              <div className={s.detailFooter}>
                <Link
                  href={`/players/${selected.id}/`}
                  className={s.profileLink}
                >
                  View full profile →
                </Link>
                <button
                  type="button"
                  className={s.archiveBtn}
                  onClick={handleArchive}
                  disabled={busy !== null}
                >
                  {busy === "archive" ? "Archiving…" : "Archive"}
                </button>
              </div>
            </>
          ) : (
            <div className={s.detailEmpty}>
              <p>Select a player to edit their photo and name.</p>
            </div>
          )}
        </div>
      </div>

      <p className={s.note}>
        Changes here update the registry and the slot picker. Roster Slots that
        already use a player keep their frozen photo until re-synced from the
        player&apos;s profile.
      </p>
    </section>
  )
}
