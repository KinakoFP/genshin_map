import { useEffect, useMemo, useState } from 'react'
import { UPCOMING_CHARACTERS } from '../data/upcoming'
import { usePersistentState } from '../hooks/usePersistentState'
import { DEFAULT_PRIMOS, forecast, type PrimoInputs } from '../lib/primos'
import { characterOdds, percent, weaponOdds } from '../lib/gacha'
import { bannerStats, latestUid } from '../lib/wishStats'
import { PanelHead } from './PanelFrame'
import { BannerValue } from './BannerValue'

const iso = (d: Date): string => d.toISOString().slice(0, 10)

function NumberField({
  label,
  value,
  onChange,
  step = 1
}: {
  label: string
  value: number
  onChange: (v: number) => void
  step?: number
}) {
  return (
    <label className="primo-field">
      <span>{label}</span>
      <input
        type="number"
        min={0}
        step={step}
        value={value}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        onFocus={() => window.api.setKeyboardFocus(true)}
        onBlur={() => window.api.setKeyboardFocus(false)}
      />
    </label>
  )
}

/**
 * « Primogemmes »: how many wishes by a date (an upcoming character's banner,
 * or any day), from what the player has and earns, against the pity left to
 * be sure of the banner character.
 */
export function PrimoCalculator({ onClose }: { onClose: () => void }) {
  const [input, setInput] = usePersistentState<PrimoInputs>('primoInputs', DEFAULT_PRIMOS)
  const value = { ...DEFAULT_PRIMOS, ...input }
  const set = <K extends keyof PrimoInputs>(k: K, v: PrimoInputs[K]): void => setInput({ ...value, [k]: v })
  const upcoming = UPCOMING_CHARACTERS.filter((c) => c.release && new Date(c.release) > new Date())
  const [target, setTarget] = usePersistentState<string>(
    'primoTarget',
    upcoming[0]?.release ?? iso(new Date(Date.now() + 42 * 86400000))
  )
  const result = useMemo(() => forecast(value, new Date(`${target}T04:00:00`)), [value, target])
  // Pity and guarantee as the imported wishes tell them.
  const [uid] = usePersistentState<string | null>('wishUid', null)
  const [known, setKnown] = useState<Partial<PrimoInputs> | null>(null)
  useEffect(() => {
    window.api.getWishes().then(
      ({ accounts, banners }) => {
        const account = accounts[uid ?? ''] ?? accounts[latestUid(accounts) ?? '']
        if (!account) return
        const character = bannerStats(account, '301', banners)
        const weapon = bannerStats(account, '302', banners)
        setKnown({
          pity: character.pity5,
          weaponPity: weapon.pity5,
          lossStreak: Math.min(3, character.streak),
          ...(character.guaranteed !== null && { guaranteed: character.guaranteed })
        })
      },
      () => {}
    )
  }, [uid])
  const differs = known && (Object.keys(known) as (keyof PrimoInputs)[]).some((k) => known[k] !== value[k])
  const enough = result.wishes >= result.worstCase
  const weaponWishes = Math.min(value.weaponWishes, result.wishes)
  const charOdds = useMemo(
    () => characterOdds(result.wishes - weaponWishes, value.pity, value.guaranteed, value.lossStreak),
    [result.wishes, weaponWishes, value.pity, value.guaranteed, value.lossStreak]
  )
  const wOdds = useMemo(
    () => (weaponWishes > 0 ? weaponOdds(weaponWishes, value.weaponPity, value.fatePoint) : null),
    [weaponWishes, value.weaponPity, value.fatePoint]
  )

  return (
    <section className="showcase plan primo" aria-label="Primogemmes">
      <PanelHead panel="primo" onClose={onClose} closeLabel="Fermer le calculateur">
        <span className="showcase__title">Primogemmes</span>
      </PanelHead>
      <div className="showcase__scroll">
        <section className="build-block">
          <header className="build-block__head">
            <span className="eyebrow">Bannières en cours</span>
            <span className="build-block__hint">ce qu’elles t’apportent</span>
          </header>
          <BannerValue />
        </section>

        <section className="build-block">
          <header className="build-block__head">
            <span className="eyebrow">Jusqu’au</span>
            <span className="build-block__hint">{result.days} jours</span>
          </header>
          <input
            type="date"
            className="line-field primo-date"
            value={target}
            min={iso(new Date())}
            onChange={(e) => e.target.value && setTarget(e.target.value)}
          />
          {upcoming.length > 0 && (
            <div className="primo-chips">
              {upcoming.map((c) => (
                <button
                  key={c.name}
                  className={`primo-chip${target === c.release ? ' is-on' : ''}`}
                  onClick={() => setTarget(c.release!)}
                  title={`Bannière de ${c.name} : ${new Date(c.release!).toLocaleDateString('fr-FR')}`}
                >
                  <img src={c.icon} alt="" />
                  {c.name}
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="build-block">
          <header className="build-block__head">
            <span className="eyebrow">Ce que tu as</span>
          </header>
          <div className="primo-grid">
            <NumberField label="Primogemmes" value={value.primos} onChange={(v) => set('primos', v)} step={10} />
            <NumberField label="Destins entrelacés" value={value.fates} onChange={(v) => set('fates', v)} />
            <NumberField label="Poussière d’étoile" value={value.starglitter} onChange={(v) => set('starglitter', v)} />
            <NumberField label="Pity actuelle" value={value.pity} onChange={(v) => set('pity', Math.min(89, v))} />
            <NumberField
              label="50/50 perdus d’affilée"
              value={value.lossStreak}
              onChange={(v) => set('lossStreak', Math.min(3, v))}
            />
          </div>
          <label className="pad-settings__toggle">
            <input type="checkbox" checked={value.guaranteed} onChange={(e) => set('guaranteed', e.target.checked)} />
            Prochain 5★ garanti (50/50 perdu la dernière fois)
          </label>
          {differs && (
            <button className="link-btn" onClick={() => setInput({ ...value, ...known })}>
              Reprendre la pity de mes vœux importés ({known.pity})
            </button>
          )}
        </section>

        <section className="build-block">
          <header className="build-block__head">
            <span className="eyebrow">Ce que tu gagnes</span>
          </header>
          <label className="pad-settings__toggle">
            <input type="checkbox" checked={value.welkin} onChange={(e) => set('welkin', e.target.checked)} />
            Bénédiction de la lune
          </label>
          <label className="pad-settings__toggle">
            <input type="checkbox" checked={value.battlePass} onChange={(e) => set('battlePass', e.target.checked)} />
            Passe de combat payant
          </label>
          <label className="pad-settings__toggle">
            <input type="checkbox" checked={value.shopFates} onChange={(e) => set('shopFates', e.target.checked)} />
            5 destins par mois à la boutique de Paimon
          </label>
          <div className="primo-grid">
            <NumberField label="Abîme, par cycle" value={value.abyss} onChange={(v) => set('abyss', v)} step={50} />
            <NumberField label="Théâtre, par cycle" value={value.theater} onChange={(v) => set('theater', v)} step={50} />
            <NumberField
              label="Événements, par version"
              value={value.eventsPerVersion}
              onChange={(v) => set('eventsPerVersion', v)}
              step={100}
            />
          </div>
        </section>

        <section className="build-block">
          <header className="build-block__head">
            <span className="eyebrow">Résultat</span>
          </header>
          <ul className="primo-lines">
            {result.lines
              .filter((l) => l.primos || l.fates)
              .map((l) => (
                <li key={l.label}>
                  <span>{l.label}</span>
                  <span>
                    {l.primos > 0 && `${l.primos.toLocaleString('fr-FR')} primos`}
                    {l.primos > 0 && l.fates > 0 && ' + '}
                    {l.fates > 0 && `${l.fates} destin${l.fates > 1 ? 's' : ''}`}
                  </span>
                </li>
              ))}
          </ul>
          <p className="primo-total">
            <strong>{result.wishes}</strong> vœux
            <span>
              {' '}
              ({result.totalPrimos.toLocaleString('fr-FR')} primogemmes + {result.totalFates} destins)
            </span>
          </p>
          <p className={`primo-verdict${enough ? ' is-ok' : ''}`}>
            {enough
              ? `Assez pour être sûr d’avoir le perso de la bannière : il en faut ${result.worstCase} au pire.`
              : `Il te faut ${result.worstCase} vœux pour être sûr d’avoir le perso de la bannière : il en manque ${result.worstCase - result.wishes}. En moyenne, un 5★ arrive vers 75 vœux.`}
          </p>
        </section>

        <section className="build-block">
          <header className="build-block__head">
            <span className="eyebrow">Tes chances</span>
            <span className="build-block__hint">
              {result.wishes - weaponWishes} vœux perso{weaponWishes > 0 ? ` · ${weaponWishes} arme` : ''}
            </span>
          </header>
          <ul className="primo-odds">
            {[
              ['Le perso de la bannière', charOdds[0]],
              ['C1', charOdds[1]],
              ['C2', charOdds[2]],
              ['C6', charOdds[6]]
            ].map(([label, p]) => (
              <li key={label as string}>
                <span>{label}</span>
                <span className="primo-odds__bar">
                  <span style={{ width: `${(p as number) * 100}%` }} />
                </span>
                <strong>{percent(p as number)}</strong>
              </li>
            ))}
            {wOdds &&
              [
                ["L'arme choisie", wOdds[0]],
                ['R2', wOdds[1]]
              ].map(([label, p]) => (
                <li key={label as string} className="is-weapon">
                  <span>{label}</span>
                  <span className="primo-odds__bar">
                    <span style={{ width: `${(p as number) * 100}%` }} />
                  </span>
                  <strong>{percent(p as number)}</strong>
                </li>
              ))}
          </ul>
          <div className="primo-grid">
            <NumberField
              label="Dont pour l’arme"
              value={value.weaponWishes}
              onChange={(v) => set('weaponWishes', v)}
              step={10}
            />
            <NumberField
              label="Pity arme"
              value={value.weaponPity}
              onChange={(v) => set('weaponPity', Math.min(79, v))}
            />
          </div>
          <label className="pad-settings__toggle">
            <input type="checkbox" checked={value.fatePoint} onChange={(e) => set('fatePoint', e.target.checked)} />
            Point de la Voie de l’Épitomé déjà gagné
          </label>
          <p className="build-note">
            Calcul exact avec la pity progressive (dès le 74e vœu perso, le 63e arme), le 50/50 à 55 % au total avec la Capture
            de brillance (0, 5, 50 puis 100 % selon les pertes d’affilée, estimation des joueurs), et 37,5 % pour l’arme choisie.
          </p>
          <p className="build-note">
            Estimation : les événements varient d’une version à l’autre. Abîme le 16 et Théâtre le 1er de chaque mois.
          </p>
        </section>
      </div>
    </section>
  )
}
