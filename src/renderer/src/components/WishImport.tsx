import { useEffect, useRef, useState } from 'react'
import type { WishImportEvent, WishSource } from '../../../shared/wishTypes'

type Method = 'auto' | 'copy' | 'copyAlt' | 'manual' | 'android' | 'ios'

const METHODS: { id: Method; name: string }[] = [
  { id: 'auto', name: 'Méthode 1' },
  { id: 'copy', name: 'Méthode 2' },
  { id: 'copyAlt', name: 'Méthode 2 alternative' },
  { id: 'manual', name: 'Manuelle' },
  { id: 'android', name: 'Android' },
  { id: 'ios', name: 'iOS' }
]

/** The addresses with a key, out of a cache file too big to hand over whole. */
async function linksInFile(file: File): Promise<string> {
  const text = new TextDecoder('latin1').decode(await file.arrayBuffer())
  return (text.match(/https:\/\/[\x21-\x7e]*[?&]authkey=[\x21-\x7e]*/g) ?? []).filter((u) => u.includes('gacha')).join('\n')
}

function Steps({ items }: { items: string[] }) {
  return (
    <ol className="wish-steps">
      {items.map((s) => (
        <li key={s}>{s}</li>
      ))}
    </ol>
  )
}

/** The same import from PowerShell: opened for the player, or the line to paste. */
function Terminal({ clipboard }: { clipboard: boolean }) {
  const [command, setCommand] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => void window.api.wishCommand(clipboard).then(setCommand, () => {}), [clipboard])
  const copy = (): void => {
    navigator.clipboard?.writeText(command).then(
      () => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      },
      () => setError('Copie impossible : sélectionne la commande à la main.')
    )
  }
  return (
    <div className="wish-terminal">
      <code>{command}</code>
      <div className="wish-actions">
        <button className="outline-btn" onClick={() => window.api.runWishCommand(clipboard).catch((e) => setError(e.message))}>
          Ouvrir dans PowerShell
        </button>
        <button className="outline-btn" onClick={copy}>
          {copied ? 'Copiée' : 'Copier la commande'}
        </button>
      </div>
      {error && <p className="build-note">{error}</p>}
      <p className="build-note">Garde Astrolabe ouvert : le lien lui est transmis tout seul, rien à recoller.</p>
    </div>
  )
}

function PasteBox({ label, busy, onImport }: { label: string; busy: boolean; onImport: (text: string) => void }) {
  const [text, setText] = useState('')
  return (
    <>
      <textarea
        className="wish-paste"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={label}
        aria-label={label}
        rows={3}
        spellCheck={false}
      />
      <button
        className="outline-btn"
        disabled={busy || !text.trim()}
        onClick={() => {
          onImport(text)
          // It holds the temporary key: not left on screen.
          setText('')
        }}
      >
        Importer
      </button>
    </>
  )
}

/**
 * Every way to import the wish history (those of paimon.moe/wish/import):
 * one button when the game is on this PC, the others under « Autres méthodes ».
 */
export function WishImport({ progress, busy }: { progress: WishImportEvent | null; busy: boolean }) {
  const [others, setOthers] = useState(false)
  const [method, setMethod] = useState<Method>('auto')
  const [waiting, setWaiting] = useState(false)
  const [folder, setFolder] = useState('')
  const [fileError, setFileError] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  // Failures come back as an event, shown by the panel.
  const run = (source: WishSource, value?: string): void => void window.api.importWishes(source, value).catch(() => {})

  // « Méthode 2 »: the copied table is picked up by itself.
  useEffect(() => {
    if (!waiting) return
    let live = true
    const timer = setInterval(() => {
      void window.api.wishLinkCopied().then((copied) => {
        if (!copied || !live) return
        live = false
        setWaiting(false)
        run('clipboard')
      })
    }, 1000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [waiting])
  useEffect(() => setWaiting(false), [method, others])
  // Opens the other ways by itself when the simple one fails.
  useEffect(() => {
    if (progress?.state === 'error') setOthers(true)
  }, [progress])

  return (
    <section className="build-block wish-import">
      <header className="build-block__head">
        <span className="eyebrow">Importer mes vœux</span>
      </header>
      <p className="build-note">Dans Genshin Impact, sur ce PC : ouvre Vœux, puis Historique, et attends que la liste s’affiche.</p>
      <button className="btn-primary" disabled={busy} onClick={() => run('game')}>
        {busy ? 'Import en cours…' : 'Importer depuis le jeu'}
      </button>
      <button className="link-btn" onClick={() => setOthers((v) => !v)} aria-expanded={others}>
        {others ? 'Masquer les autres méthodes' : 'Autres méthodes (terminal, copie, Android, iOS…)'}
      </button>
      {others && (
        <>
          <div className="text-tabs text-tabs--wrap" role="tablist" aria-label="Méthode d'import">
            {METHODS.map((m) => (
              <button
                key={m.id}
                role="tab"
                aria-selected={method === m.id}
                className={`text-tab${method === m.id ? ' is-active' : ''}`}
                onClick={() => setMethod(m.id)}
              >
                {m.name}
              </button>
            ))}
          </div>
          {method === 'auto' && (
            <>
              <p className="build-note">La même chose que le bouton ci-dessus, depuis un terminal.</p>
              <Steps items={['Ouvre l’historique des vœux en jeu.', 'Lance cette commande.']} />
              <Terminal clipboard={false} />
            </>
          )}
          {method === 'copy' && (
            <>
              <Steps
                items={[
                  'Clique sur « Attendre la copie ».',
                  'En jeu, ouvre l’historique des vœux et clique dans le tableau.',
                  'Appuie sur Ctrl+A, puis Ctrl+C : l’import démarre tout seul.'
                ]}
              />
              <button className="outline-btn" disabled={busy} onClick={() => setWaiting((v) => !v)}>
                {waiting ? 'En attente de la copie… (annuler)' : 'Attendre la copie'}
              </button>
            </>
          )}
          {method === 'copyAlt' && (
            <>
              <p className="build-note">La méthode 2 depuis un terminal, si l’app ne voit pas la copie.</p>
              <Steps
                items={['Lance cette commande.', 'En jeu, clique dans le tableau de l’historique, puis Ctrl+A et Ctrl+C.']}
              />
              <Terminal clipboard />
            </>
          )}
          {method === 'manual' && (
            <>
              <p className="build-note">Le dossier où le jeu est installé :</p>
              <input
                className="wish-paste"
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                placeholder="D:\Jeux\Genshin Impact"
                aria-label="Dossier du jeu"
                spellCheck={false}
              />
              <button className="outline-btn" disabled={busy || !folder.trim()} onClick={() => run('folder', folder)}>
                Chercher dans ce dossier
              </button>
              <p className="build-note">
                Ou le fichier <code>data_2</code>, dans GenshinImpact_Data → webCaches → le dossier le plus récent → Cache →
                Cache_Data :
              </p>
              <button className="outline-btn" disabled={busy} onClick={() => file.current?.click()}>
                Choisir le fichier data_2
              </button>
              <input
                ref={file}
                type="file"
                hidden
                onChange={(e) => {
                  const picked = e.target.files?.[0]
                  e.target.value = ''
                  setFileError(null)
                  if (picked)
                    linksInFile(picked).then(
                      (links) => run('text', links),
                      () => setFileError('Fichier illisible : ferme le jeu, puis réessaie.')
                    )
                }}
              />
              {fileError && <p className="build-note">{fileError}</p>}
              <p className="build-note">Ou le lien de l’historique :</p>
              <PasteBox label="https://…" busy={busy} onImport={(t) => run('text', t)} />
            </>
          )}
          {method === 'android' && (
            <>
              <Steps
                items={[
                  'En jeu, ouvre Vœux, puis Historique, et attends l’affichage.',
                  'Coupe le Wi-Fi et les données mobiles, puis touche « actualiser » en haut à droite.',
                  'Une page d’erreur s’affiche : appui long sur le texte, « Tout sélectionner », copier.',
                  'Réactive la connexion, envoie-toi le texte sur ce PC et colle-le ici.'
                ]}
              />
              <PasteBox label="Page Web non disponible…" busy={busy} onImport={(t) => run('text', t)} />
            </>
          )}
          {method === 'ios' && (
            <>
              <p className="build-note">
                Passe par Stream, une app de l’App Store qui enregistre les connexions de l’iPhone. Plus simple si tu peux :
                connecte ton compte une fois sur un PC.
              </p>
              <Steps
                items={[
                  'Dans Stream : « Sniff Now », accepte le VPN, puis installe son certificat (Réglages → Général → VPN et gestion de l’appareil).',
                  'Relance « Sniff Now », puis ouvre l’historique des vœux en jeu et attends l’affichage.',
                  'Reviens dans Stream, arrête, puis ouvre « Sniff History » et la requête qui contient « getGachaLog ».',
                  'Onglet « Request » : copie le lien, envoie-le-toi sur ce PC et colle-le ici.',
                  'Supprime ensuite le certificat et le VPN de Stream.'
                ]}
              />
              <PasteBox label="https://…getGachaLog…" busy={busy} onImport={(t) => run('text', t)} />
            </>
          )}
        </>
      )}
      <p className="build-source">
        Lecture seule : rien n’est modifié dans le jeu. Le lien contient une clé temporaire, envoyée uniquement à HoYoverse et
        jamais enregistrée : ne le partage avec personne.
      </p>
    </section>
  )
}
