"use client"

import { useMemo, useRef, useState, type KeyboardEvent } from "react"
import Image from "next/image"
import * as Popover from "@radix-ui/react-popover"
import clsx from "clsx"

import type { PlayerLibrary } from "../../_static/builder-types"
import type { PlayerRow } from "../../../../players/_static/player"

import s from "./style.module.css"

type PlayerNameComboboxProps = {
  /** Input id (uniqueness is the caller's job, e.g. `name-${slot.number}`). */
  id: string
  /** Committed slot name — the registry player's display name, or "". */
  value: string
  /** Active League's registry: names (and photos) for suggestions. */
  library: PlayerLibrary
  /**
   * Names already used by other Roster Slots — hidden from suggestions (a
   * player fills one slot per Roster). Lowercased by the caller.
   */
  usedElsewhere?: ReadonlySet<string>
  placeholder?: string
  "aria-label"?: string
  /** Commit a selection. `playerId` is set when the player was just created. */
  onChange: (name: string, playerId?: string) => void
  /** Register a typed name as a new player; returns the created row. */
  onCreatePlayer?: (name: string) => Promise<PlayerRow | null>
}

/**
 * Roster Slot player picker.
 *
 * Strict: a slot only ever holds a **registered player**. Typing filters the
 * registry; the value commits on selection, not on keystroke. A name that is
 * not in the registry offers an inline "Add as a new player" action, so the
 * Operator never has to leave the Squad tab.
 */
export default function PlayerNameCombobox({
  id,
  value,
  library,
  usedElsewhere,
  placeholder,
  onChange,
  onCreatePlayer,
  "aria-label": ariaLabel,
}: PlayerNameComboboxProps) {
  const [query, setQuery] = useState(value)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const listId = `${id}-suggestions`
  const inputRef = useRef<HTMLInputElement>(null)

  // While editing show the typed query; otherwise show the committed value.
  const inputValue = open ? query : value

  const names = useMemo(
    () => Object.keys(library).sort((a, b) => a.localeCompare(b)),
    [library]
  )

  const current = value.trim().toLowerCase()

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    const pool = q
      ? names.filter((name) => name.toLowerCase().includes(q))
      : names
    return pool.filter((name) => {
      const lower = name.toLowerCase()
      if (lower === current) return true
      return !usedElsewhere || !usedElsewhere.has(lower)
    })
  }, [names, query, usedElsewhere, current])

  const trimmedQuery = query.trim()
  const exactMatch = trimmedQuery
    ? names.some((name) => name.toLowerCase() === trimmedQuery.toLowerCase())
    : false
  const usedByOther =
    trimmedQuery.length > 0 &&
    trimmedQuery.toLowerCase() !== current &&
    Boolean(usedElsewhere?.has(trimmedQuery.toLowerCase()))
  const canAdd =
    Boolean(onCreatePlayer) &&
    trimmedQuery.length > 0 &&
    !exactMatch &&
    !usedByOther

  const clampedIndex =
    matches.length === 0 ? -1 : Math.min(activeIndex, matches.length - 1)

  function openList() {
    setQuery(value)
    setActiveIndex(0)
    setError(null)
    setOpen(true)
  }

  function select(name: string) {
    onChange(name)
    setQuery(name)
    setOpen(false)
    inputRef.current?.focus()
  }

  async function addPlayer() {
    if (!onCreatePlayer || !trimmedQuery || creating) return
    setCreating(true)
    setError(null)
    try {
      const player = await onCreatePlayer(trimmedQuery)
      if (player) {
        onChange(player.display_name, player.id)
        setQuery(player.display_name)
        setOpen(false)
      }
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not add this player."
      )
    } finally {
      setCreating(false)
    }
  }

  function handleBlur() {
    // Let a pointer-down selection land before we settle the value.
    window.setTimeout(() => {
      setOpen(false)
      const trimmed = query.trim()
      if (!trimmed) {
        if (value) onChange("")
        setQuery("")
        return
      }
      const exact = names.find(
        (name) => name.toLowerCase() === trimmed.toLowerCase()
      )
      if (exact) {
        if (exact !== value) onChange(exact)
        setQuery(exact)
        return
      }
      // Unknown name — revert to the committed value.
      setQuery(value)
    }, 0)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault()
        openList()
      }
      return
    }
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault()
        setActiveIndex((index) => Math.min(index + 1, matches.length - 1))
        break
      case "ArrowUp":
        event.preventDefault()
        setActiveIndex((index) => Math.max(index - 1, 0))
        break
      case "Enter":
        event.preventDefault()
        if (matches.length > 0 && clampedIndex >= 0) {
          select(matches[clampedIndex])
        } else if (canAdd) {
          void addPlayer()
        }
        break
      case "Escape":
        event.preventDefault()
        setQuery(value)
        setOpen(false)
        break
      default:
        break
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Anchor asChild>
        <input
          ref={inputRef}
          id={id}
          name={`player-${id}`}
          type="text"
          className={s.input}
          value={inputValue}
          placeholder={placeholder}
          aria-label={ariaLabel}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          data-1p-ignore="true"
          data-lpignore="true"
          data-form-type="other"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && clampedIndex >= 0 ? `${listId}-${clampedIndex}` : undefined
          }
          onChange={(event) => {
            setQuery(event.target.value)
            setActiveIndex(0)
            setOpen(true)
          }}
          onFocus={openList}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
        />
      </Popover.Anchor>

      <Popover.Content
        className={s.menuContent}
        align="start"
        sideOffset={4}
        collisionPadding={8}
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        {matches.length > 0 ? (
          <ul
            id={listId}
            role="listbox"
            aria-label="Player suggestions"
            className={s.list}
          >
            {matches.map((name, index) => (
              <li
                key={name}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === clampedIndex}
                className={clsx(s.item, index === clampedIndex && s.active)}
                onPointerDown={(event) => {
                  event.preventDefault()
                  select(name)
                }}
                onMouseEnter={() => setActiveIndex(index)}
              >
                {library[name] ? (
                  <Image
                    src={library[name]}
                    alt=""
                    width={24}
                    height={24}
                    className={s.itemThumb}
                  />
                ) : (
                  <span className={s.itemThumbEmpty} aria-hidden="true" />
                )}
                <span className={s.itemName}>{name}</span>
              </li>
            ))}
          </ul>
        ) : null}

        {canAdd ? (
          <button
            type="button"
            className={s.addOption}
            disabled={creating}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => {
              void addPlayer()
            }}
          >
            {creating ? "Adding…" : `Add “${trimmedQuery}” as a new player`}
          </button>
        ) : null}

        {error ? <p className={s.error}>{error}</p> : null}

        {matches.length === 0 && !canAdd ? (
          <p className={s.noMatch}>
            {trimmedQuery
              ? "No registered player matches."
              : "All registered players are already in this Roster."}
          </p>
        ) : null}
      </Popover.Content>
    </Popover.Root>
  )
}
