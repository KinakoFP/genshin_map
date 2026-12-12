import { useEffect, useState } from 'react'
import type { MapNotice } from '../../../shared/mapTypes'
import { LANG } from '../hooks/useMapData'
import { readPersisted, writePersisted } from '../hooks/usePersistentState'

/** updateTime of the newest announcement already shown. */
const SEEN_KEY = 'noticeSeen'

interface Block {
  text: string
  /** A paragraph that is all bold: the announcement's title line. */
  heading: boolean
}

/**
 * HoYoLAB writes announcements as HTML. Only the text of each paragraph is
 * kept (parsed, never injected), so nothing from the page runs here.
 */
function toBlocks(html: string): Block[] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const paragraphs = [...doc.body.querySelectorAll('p, li, h1, h2, h3')]
  const source = paragraphs.length > 0 ? paragraphs : [doc.body]
  return source
    .map((el) => {
      const clean = (t: string | null): string => (t ?? '').replace(/\s+/g, ' ').trim()
      const text = clean(el.textContent)
      const bold = clean([...el.querySelectorAll('strong, b')].map((b) => b.textContent).join(''))
      return { text, heading: /^H\d$/.test(el.tagName) || (bold.length > 0 && bold === text) }
    })
    .filter((b) => b.text.length > 0)
}

function formatDate(seconds: number): string {
  return new Date(seconds * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
}

/**
 * The official map's announcements, shown once at launch when HoYoLAB has
 * published one since the last time (and the very first time, with the
 * latest one). Closing marks them as read.
 */
export function NoticeDialog({ hidden }: { hidden: boolean }) {
  const [notices, setNotices] = useState<MapNotice[]>([])

  useEffect(() => {
    // After the map and the update check; offline = no dialog.
    const t = setTimeout(() => {
      window.api
        .getMapNotices(LANG)
        .then((list) => {
          if (list.length === 0) return
          const seen = readPersisted<number>(SEEN_KEY)
          const fresh = seen === undefined ? list.slice(0, 1) : list.filter((n) => n.updateTime > seen)
          setNotices(fresh)
        })
        .catch(() => {})
    }, 2500)
    return () => clearTimeout(t)
  }, [])

  const close = (): void => {
    writePersisted(SEEN_KEY, Math.max(...notices.map((n) => n.updateTime)))
    setNotices([])
  }

  const open = notices.length > 0 && !hidden
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  if (!open) return null

  return (
    <div className="mini-dialog" role="dialog" aria-modal="true" aria-labelledby="notice-title">
      <div className="mini-dialog__panel notice-dialog">
        <span className="eyebrow">Carte officielle HoYoLAB</span>
        <h2 id="notice-title" className="mini-dialog__title notice-dialog__title">
          {notices.length > 1 ? 'Nouvelles annonces' : 'Nouvelle annonce'}
        </h2>
        <div className="notice-dialog__body">
          {notices.map((notice) => (
            <article key={`${notice.id}-${notice.updateTime}`} className="notice-dialog__notice">
              <time className="notice-dialog__date">{formatDate(notice.updateTime)}</time>
              {toBlocks(notice.content).map((block, i) =>
                block.heading ? (
                  <h3 key={i} className="notice-dialog__heading">
                    {block.text}
                  </h3>
                ) : (
                  <p key={i}>{block.text}</p>
                )
              )}
            </article>
          ))}
        </div>
        <div className="update-dialog__actions">
          <button className="btn-primary" onClick={close} autoFocus>
            Compris
          </button>
        </div>
      </div>
    </div>
  )
}
