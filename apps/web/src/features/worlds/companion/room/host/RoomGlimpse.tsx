import { useEffect, useState } from 'react'
import { readCompanionHidden } from '../../config'
import { isRoomSupportedAssetKey, type RoomGlimpseSummary } from '../types'
import { readRoomGlimpse, subscribeRoomGlimpse } from './RoomStore'
import './room-entry.css'

export type RoomGlimpseProps = {
  assetKey: string
  readerScope: string
  characterName: string
  onOpenRoom: (focusThingId?: string | null) => void
}

/**
 * Lightweight, safe glimpse on the person page anchor only.
 * Reads ONLY the cached summary (never runs full room physics or AI in chat!).
 */
export function RoomGlimpse({ assetKey, readerScope, characterName, onOpenRoom }: RoomGlimpseProps) {
  const [summary, setSummary] = useState<RoomGlimpseSummary | null>(null)
  const [hidden, setHidden] = useState(() => readCompanionHidden())

  useEffect(() => {
    setHidden(readCompanionHidden())
    if (!isRoomSupportedAssetKey(assetKey)) return
    let alive = true
    void readRoomGlimpse(readerScope, assetKey).then(next => {
      if (alive) setSummary(next)
    })
    const unsub = subscribeRoomGlimpse(readerScope, assetKey, next => {
      if (alive) setSummary(next)
    })
    const onStorage = () => setHidden(readCompanionHidden())
    window.addEventListener('storage', onStorage)
    return () => {
      alive = false
      unsub()
      window.removeEventListener('storage', onStorage)
    }
  }, [assetKey, readerScope])

  if (hidden || !isRoomSupportedAssetKey(assetKey) || !summary?.featuredThing) {
    return null
  }

  const item = summary.featuredThing
  const icon = item.kind === 'lamp' ? (item.lit ? '✦' : '◌') : item.kind === 'windmill' ? '✺' : '◈'

  return (
    <button
      type="button"
      className="folio-room-glimpse"
      data-room-glimpse={item.instanceId}
      onClick={() => onOpenRoom(item.instanceId)}
      title={`查看${characterName}药房里的${item.label}`}
    >
      <span className="folio-room-glimpse-glyph" aria-hidden="true">{icon}</span>
      <span className="folio-room-glimpse-text">药房近物 · {item.label}</span>
    </button>
  )
}
