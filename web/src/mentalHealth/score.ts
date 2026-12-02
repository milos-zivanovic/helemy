import type { TFunction } from 'i18next'

// Scores are 1 (very bad) to 10 (great); a day's score has one decimal ("7.5" from the API).
export const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const
// An emotion's intensity: 1 (barely) to 5 (very strong).
export const INTENSITIES = [1, 2, 3, 4, 5] as const

// Five colour bands from red to green. Tailwind finds classes by reading the source as text, so
// every class is written out in full here (a class built as `bg-${colour}-500` would never exist).
const BANDS = [
  { upTo: 2.5, solid: 'bg-red-500 text-white', soft: 'bg-red-100 text-red-800' },
  { upTo: 4.5, solid: 'bg-orange-500 text-white', soft: 'bg-orange-100 text-orange-800' },
  { upTo: 6.5, solid: 'bg-amber-400 text-amber-950', soft: 'bg-amber-100 text-amber-800' },
  { upTo: 8.5, solid: 'bg-lime-500 text-lime-950', soft: 'bg-lime-100 text-lime-800' },
  { upTo: 10, solid: 'bg-green-600 text-white', soft: 'bg-green-100 text-green-800' },
]

/**
 * Background and text classes for a score: `solid` for a strong mark (a calendar day, a badge),
 * `soft` for a light one. No score: grey.
 */
export function scoreTone(
  score: string | number | null | undefined,
  variant: 'solid' | 'soft' = 'solid',
): string {
  if (score === null || score === undefined || score === '') return 'bg-slate-100 text-slate-500'
  const value = Number(score)
  const band = BANDS.find((item) => value <= item.upTo) ?? BANDS[BANDS.length - 1]
  return band[variant]
}

// One word per band. Written out: the i18n keys are typed, and a key built from a number
// (`scoreLabels.${band}`) can't be checked against the translation files.
const BAND_LABELS = [
  'mentalHealth.scoreLabels.0',
  'mentalHealth.scoreLabels.1',
  'mentalHealth.scoreLabels.2',
  'mentalHealth.scoreLabels.3',
  'mentalHealth.scoreLabels.4',
] as const

/** The word for a whole score: 1-2 very bad ... 9-10 great. */
export function scoreLabel(score: number, t: TFunction): string {
  const band = BANDS.findIndex((item) => score <= item.upTo)
  return t(BAND_LABELS[band === -1 ? BANDS.length - 1 : band])
}

/**
 * An emotion's name in the current language: the seeded ones are translated by `key`; one added
 * in the admin has no translation yet and shows its own (Serbian) `name`.
 */
export function emotionName(emotion: { key: string; name: string }, t: TFunction): string {
  return t(`mentalHealth.emotions.${emotion.key}`, { defaultValue: emotion.name })
}
