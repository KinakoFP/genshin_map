import { useEffect, useState } from 'react'
import type { Showcase } from '../../../shared/buildTypes'
import { usePersistentState } from '../hooks/usePersistentState'

/** Namecards come from Project Amber, profile pictures (round ones) from Enka.Network: images only, nothing sent. */
export const namecardUrl = (name: string): string => `https://gi.yatta.moe/assets/UI/namecard/${name}.png`
export const pictureUrl = (name: string): string => `https://enka.network/ui/${name}.png`

/**
 * The player's namecard across the top of the sidebar, with their profile
 * picture, name and rank, read with the showcase (same UID, same cache).
 * Nothing until a UID is set in « Vitrine et builds ».
 */
export function ProfileBanner({ onOpen }: { onOpen: () => void }) {
  const [uid] = usePersistentState<string>('showcaseUid', '')
  const [player, setPlayer] = useState<Showcase['player'] | null>(null)
  useEffect(() => {
    setPlayer(null)
    if (!uid) return
    let live = true
    window.api.getShowcase(uid).then(
      (d) => live && setPlayer(d.player),
      () => {}
    )
    return () => {
      live = false
    }
  }, [uid])
  if (!player) return null
  return (
    <button className="profile-banner" onClick={onOpen} title="Ouvrir ta vitrine">
      {player.namecard && (
        <img className="profile-banner__card" src={namecardUrl(player.namecard)} alt="" decoding="async" draggable={false} />
      )}
      {player.picture && <img className="profile-banner__pic" src={pictureUrl(player.picture)} alt="" decoding="async" />}
      <span className="profile-banner__text">
        <b>{player.nickname}</b>
        <small>
          Rang {player.level}
          {player.worldLevel !== null && ` · Monde ${player.worldLevel}`}
        </small>
      </span>
    </button>
  )
}
