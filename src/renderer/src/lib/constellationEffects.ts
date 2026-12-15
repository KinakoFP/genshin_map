import type { TalentKey } from './talentPriority'
import type { TalentScaling } from './damage'
import { plainPassive } from './weaponSim'

/**
 * Reads what a constellation does to its character's own damage out of its
 * French text: which stat or multiplier, by how much once stacked, on which
 * talent, and how often. What can't be turned into a number (an extra hit, a
 * shorter cooldown, a condition that rarely holds) is only reported, never
 * guessed.
 */

export type ConsStat = 'ATK' | 'HP' | 'DEF' | 'EM'

export interface ConsEffect {
  key:
    | 'ATTACK_PERCENT'
    | 'HP_PERCENT'
    | 'DEFENSE_PERCENT'
    | 'ELEMENT_MASTERY'
    | 'CRITICAL'
    | 'CRITICAL_HURT'
    | 'DMG'
    | 'RES_SHRED'
    | 'DEF_IGNORE'
    /** Flat base ATK. */
    | 'BASE_ATTACK'
    /** Multiplies lunar reaction damage on its own (« élévation »). */
    | 'ELEVATION'
    /** Damage added to each hit: `value` × `stat`. */
    | 'FLAT'
  value: number
  stat?: ConsStat
  /** Talents whose damage it touches; null for all of it. */
  on: TalentKey[] | 'lunar' | null
  /** Share of the time it is up. */
  uptime: number
}

export interface ConsReading {
  effects: ConsEffect[]
  /** It also adds damage that isn't counted. */
  more: boolean
  /** It (also) helps the rest of the team. */
  team: boolean
}

const num = (s: string): number => Number(s.replace(',', '.'))
const N = '([\\d,]+)'
/** « de 14 % », « de 10 %/20 %/40 % » (the last one, fully stacked). */
const PCT = `(?:de |d'un bonus de )?(?:[\\d,]+ ?%/)*${N} ?%`
const UP = "(?:est |sont )?augment(?:ent|e|ée?s?|ant)(?: (?:également|davantage|aussi))?"

const OTHERS = /hormis|autres (?:personnages|membres)|autres que|mais n'est pas déployé/
/** Needs to be nearly dead: not how the character is played. */
const SURVIVAL = /\bpv\b[^.]*(?:inférieurs? à|sous le seuil|en dessous)|vaincue?s?\b/
/** One hit of a string, or a replaced value: its weight isn't known. */
const ONE_HIT = /\b\d+e (?:coup|attaque)|(?:première|prochaine|dernière) (?:attaque|flèche)|d'origine|augmente maintenant|à partir du|est fixé/
const NOT_DAMAGE = /résistance à l'interruption|rés à l'interruption|doit être déjà débloquée|devant déjà être débloquée/
const MORE =
  /inflig|\bdgt\b|attaque (?:supplémentaire|coordonnée)|(?:utilisation|flèche|épée|torrent|miroir)s? supplémentaires?|cumul|\btdr\b|ne requiert pas|ne consomment? pas|s'améliore|comptabilisé|nombre maximum|prolonge|limite|plus rapidement/

const labelName = (label: string): string =>
  label
    .toLowerCase()
    .replace(/\(.*?\)|«|»|\d+e?r?|\bdgt\b|coup\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Which talents a passage names: by name, by kind of attack, or by one of their lines. */
export function talentsIn(passage: string, talents: Partial<Record<TalentKey, TalentScaling>>): TalentKey[] {
  const out = new Set<TalentKey>()
  const keys = Object.keys(talents) as TalentKey[]
  for (const key of keys) {
    const t = talents[key]!
    const name = t.name.toLowerCase().replace(/^attaque normale\s*:?\s*/, '')
    if (name.length > 4 && passage.includes(name)) out.add(key)
    for (const l of t.lines) {
      const label = labelName(l.label)
      if (label.length >= 10 && !/compétence|durée|recharge|énergie|attaque|chute|endurance|bonus/.test(label) && passage.includes(label))
        out.add(key)
    }
  }
  if (/compétences? élémentaires?/.test(passage)) out.add('skill')
  if (/déchaînements? élémentaires?/.test(passage)) out.add('burst')
  if (/attaques? (?:normales?|chargées?|plongeantes?)/.test(passage)) {
    // Some skills bring their own normal attacks (Mavuika, Raiden…).
    const own = keys.find((k) => k !== 'normal' && talents[k]!.lines.some((l) => /attaque (?:normale|chargée)/i.test(l.label)))
    if (own === 'skill') out.add('skill')
    else out.add('normal')
  }
  return [...out]
}

export function readConstellation(text: string, talents: Partial<Record<TalentKey, TalentScaling>>): ConsReading {
  const plain = plainPassive(text).replace(/[  ]/g, ' ').replace(/’/g, "'")
  const reading: ConsReading = { effects: [], more: false, team: false }
  let last: ConsEffect[] = []
  for (const raw of plain.split(/(?<=\.)\s+|\n+|\s;\s|·/)) {
    const t = raw.toLowerCase().trim()
    if (!t) continue
    if (SURVIVAL.test(t)) {
      if (!reading.effects.length) return reading
      continue
    }
    const stacks = /cumulé (\d+) fois/.exec(t)
    const every = /(?:une|1) (?:seule )?fois toutes les ([\d,]+) s/.exec(t)
    if (stacks || (every && !/\d ?%/.test(t))) {
      // About the effect described just before.
      for (const e of last) {
        if (stacks && e.value < 1) e.value *= Number(stacks[1])
        else if (stacks && e.key === 'ELEMENT_MASTERY') e.value *= Number(stacks[1])
        if (every) e.uptime = Math.min(e.uptime, (DURATION.get(e) ?? 99) / num(every[1]))
      }
      if (!last.length && MORE.test(t)) reading.more = true
      continue
    }
    // « les ennemis … en subissant des DGT de réaction »: whoever deals them.
    if (OTHERS.test(t) || /en subissant des dgt/.test(t)) {
      reading.team = true
      continue
    }
    if (/tous les personnages|personnage déployé|personnages de l'équipe/.test(t)) reading.team = true
    if (NOT_DAMAGE.test(t) && !/\d ?%/.test(t)) continue
    if (ONE_HIT.test(t)) {
      if (MORE.test(t) || /%|pts/.test(t)) reading.more = true
      continue
    }

    const found: ConsEffect[] = []
    const lasts = /pendant ([\d,]+) s/.exec(t)
    // « Lors de l'état … accordé par X », « pendant la durée de X »: X's damage.
    const state = /(?:état|durée)[^,]*(?:accordé|conféré|de |d')[^,]*,/.exec(t)
    const during = state ? talentsIn(state[0], talents) : []
    const push = (key: ConsEffect['key'], m: RegExpExecArray, scale = 100, stat?: ConsStat): void => {
      let value = num(m[m.length - 1])
      const after = t.slice(m.index + m[0].length)
      const cap = new RegExp(`(?:maximum de|jusqu'à) ${N} ?(?:%|pts)`).exec(after)
      if (cap && num(cap[1]) > value) value = num(cap[1])
      // The damage it's about: between « DGT » or « CRIT » and the number.
      const limited = key === 'DMG' || key === 'CRITICAL' || key === 'CRITICAL_HURT' || key === 'FLAT'
      let target = talentsIn(m[0], talents)
      // « Lorsque X …, chaque Y en augmente le taux CRIT », « X inflige un bonus de DGT équivalant à »
      if (!target.length && (key === 'FLAT' || /\ben augmente/.test(t))) target = talentsIn(t.slice(0, m.index), talents)
      const lunar = key === 'ELEVATION' || /séléno|réaction sélène/.test(m[0])
      const own = limited && target.length ? target : null
      const e: ConsEffect = {
        key,
        value: value / scale,
        on: lunar ? 'lunar' : (own ?? (key === 'DEF_IGNORE' || limited ? (during.length ? during : null) : null)),
        uptime: every && lasts ? Math.min(1, num(lasts[1]) / num(every[1])) : 1,
        ...(stat ? { stat } : {})
      }
      DURATION.set(e, lasts ? num(lasts[1]) : 99)
      found.push(e)
    }
    const run = (re: string): RegExpExecArray | null => new RegExp(re).exec(t)
    let m: RegExpExecArray | null

    if ((m = run(`(?:dgt[^.]*?augment|bonus de dgt)[^.%]*?équivalant (?:respectivement )?à ${N} ?%`))) {
      const of = /(pv max|maîtrise élémentaire|atq|déf)/.exec(t.slice(m.index + m[0].length))
      const stat = of ? ({ 'pv max': 'HP', 'maîtrise élémentaire': 'EM', atq: 'ATK', déf: 'DEF' } as const)[of[1] as 'atq'] : undefined
      push('FLAT', m, 100, stat)
      // Without the hits it adds to, its weight is unknown.
      const e = found[found.length - 1]
      if (!stat || !Array.isArray(e.on)) {
        found.pop()
        reading.more = true
      }
    } else if ((m = run(`élévation de ${N} ?%`))) push('ELEVATION', m)
    else {
      if (!/équivalant/.test(t)) {
        if ((m = run(`atq de base ${UP} de ${N} pts`))) push('BASE_ATTACK', m, 1)
        else if ((m = run(`\\batq\\b(?: de base)?(?: de [^.,;%]{2,30}?)? ${UP} ${PCT}`) ?? run(`augment[^.,%]*?\\batq\\b[^.,%]*? ${PCT}`)))
          push('ATTACK_PERCENT', m)
        if ((m = run(`\\bpv max(?: de [^.,;%]{2,30}?)? ${UP} ${PCT}`) ?? run(`augment[^.%]*?\\bpv max\\b[^.%]*? ${PCT}`)))
          push('HP_PERCENT', m)
        if ((m = run(`(?<!ennemis? )\\bdéf\\b(?: de [^.,;%]{2,30}?)? ${UP} ${PCT}`))) push('DEFENSE_PERCENT', m)
        if ((m = run(`maîtrise élémentaire(?: de [^.,;%]{2,30}?)? ${UP} (?:respectivement )?de ${N}[^.%]*?pts`))) {
          push('ELEMENT_MASTERY', m, 1)
        }
      }
      if ((m = run(`taux crit(?:(?!dgt crit)[^.%])*? ${PCT}`))) push('CRITICAL', m)
      if ((m = run(`dgt crit[^.%]*? ${PCT}`))) {
        push('CRITICAL_HURT', m)
        // « le taux CRIT des attaques normales … et leurs DGT CRIT »
        const rate = found.find((e) => e.key === 'CRITICAL')
        const e = found[found.length - 1]
        if (rate && !e.on) e.on = rate.on
      }
      if ((m = run(`\\brés [^.%]*?(?:diminu|rédui|baiss)[^.%]*? ${PCT}`) ?? run(`(?:diminu|rédui|baiss)[^.%]*?\\brés [^.%]*? ${PCT}`)))
        push('RES_SHRED', m)
      if (
        (m =
          run(`ignorent? ${N} ?% de (?:la )?déf`) ??
          run(`\\bdéf (?:de |des |d')[^.%]*?(?:diminu|rédui)[^.%]*? ${PCT}`) ??
          run(`(?:diminu|rédui)[^.%]*?\\bdéf des? [^.%]*? ${PCT}`) ??
          run(`leur déf (?:diminu|est rédui)[^.%]*? ${PCT}`))
      )
        push('DEF_IGNORE', m)
      if (
        !found.some((e) => e.key === 'CRITICAL' || e.key === 'CRITICAL_HURT') &&
        (m =
          run(`\\bdgt\\b(?! crit)[^.%]{0,160}? ${UP} ${PCT}`) ??
          run(`bonus de dgt(?: [a-zéè]+)? ${PCT}`) ??
          run(`augment[^.%]{0,40}\\bdgt\\b(?! crit)[^.%]{0,120}? ${PCT}`))
      )
        push('DMG', m)
      else if ((m = run(`cumul maximum ?: ?${N} ?%`)) && /dgt/i.test(plain)) {
        push('DMG', m)
        // Builds up over time: not at its cap from the start.
        found[found.length - 1].uptime = 0.6
        reading.more = false
      }
    }
    // More than doubling a hit: it can't be all of them. « 0,2 % par point »:
    // the number of points isn't known.
    const perPoint = /chaque point|par point/.test(t)
    const kept = found.filter((e) => !(e.key === 'DMG' && e.value > 1) && !(perPoint && e.value < 0.02))
    if (kept.length < found.length) reading.more = true
    // Hits on top of what was counted, or nothing counted though it's about damage.
    if (!kept.length && MORE.test(t) && !/^[^.]*(?:récupère|soigne|restaure|absorb)[^.]*$/.test(t)) reading.more = true
    if (kept.length && /\bchaque\b/.test(t) && !/maximum|jusqu'à/.test(t)) reading.more = true
    if (/inflig[^.]*supplémentaire|instance supplémentaire|de plus,[^.]*inflige/.test(t)) reading.more = true
    if (kept.length) {
      reading.effects.push(...kept)
      last = kept
    }
  }
  return reading
}

/** Seconds an effect lasts, for a cooldown given in the next sentence. */
const DURATION = new WeakMap<ConsEffect, number>()
