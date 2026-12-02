import { useTranslation } from 'react-i18next'

import { type Emotion, useEmotions } from './hooks'
import { INTENSITIES, emotionName } from './score'

export type PickedEmotion = { emotion_id: number; intensity: number }

const DEFAULT_INTENSITY = 3

/**
 * Emotions as toggle chips, pleasant and unpleasant ones apart. Every picked emotion then gets a
 * row with its intensity (1-5). The value is the list the API takes: [{emotion_id, intensity}].
 * A "controlled" component: it keeps no state of its own, the parent owns the list and gets every
 * change through onChange (like a form field whose value lives in the form, not in the widget).
 */
export function EmotionPicker({
  value,
  onChange,
}: {
  value: PickedEmotion[]
  onChange: (value: PickedEmotion[]) => void
}) {
  const { t } = useTranslation()
  const emotions = useEmotions()
  const picked = new Map(value.map((item) => [item.emotion_id, item.intensity]))

  const toggle = (emotion: Emotion) =>
    onChange(
      picked.has(emotion.id)
        ? value.filter((item) => item.emotion_id !== emotion.id)
        : [...value, { emotion_id: emotion.id, intensity: DEFAULT_INTENSITY }],
    )
  const setIntensity = (emotionId: number, intensity: number) =>
    onChange(value.map((item) => (item.emotion_id === emotionId ? { ...item, intensity } : item)))

  if (!emotions.data) return null
  const byId = new Map(emotions.data.map((emotion) => [emotion.id, emotion]))
  const groups: [string, Emotion[]][] = [
    [t('mentalHealth.entries.pleasant'), emotions.data.filter((emotion) => emotion.is_positive)],
    [t('mentalHealth.entries.unpleasant'), emotions.data.filter((emotion) => !emotion.is_positive)],
  ]

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-sm font-medium text-slate-700">
        {t('mentalHealth.fields.emotions')}
      </legend>
      {groups.map(([title, items], index) => (
        <div key={title} className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-slate-500">{title}</p>
          <div className="flex flex-wrap gap-1.5">
            {items.map((emotion) => (
              <label
                key={emotion.id}
                className={`has-focus-visible:ring-brand-300 flex cursor-pointer items-center rounded-full border px-3 py-1 text-sm transition-colors has-focus-visible:ring-2 ${
                  !picked.has(emotion.id)
                    ? 'border-slate-200 text-slate-700 hover:border-slate-300'
                    : index === 0
                      ? 'border-green-500 bg-green-50 text-green-800'
                      : 'border-rose-400 bg-rose-50 text-rose-800'
                }`}
              >
                <input
                  type="checkbox"
                  checked={picked.has(emotion.id)}
                  onChange={() => toggle(emotion)}
                  className="sr-only"
                />
                {emotionName(emotion, t)}
              </label>
            ))}
          </div>
        </div>
      ))}

      {value.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-100">
          <p className="text-xs font-medium text-slate-500">
            {t('mentalHealth.entries.intensity')}
          </p>
          {value.map((item) => {
            const emotion = byId.get(item.emotion_id)
            if (!emotion) return null
            return (
              <div key={item.emotion_id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-sm">{emotionName(emotion, t)}</span>
                <IntensityPicker
                  label={t('mentalHealth.entries.intensityOf', {
                    emotion: emotionName(emotion, t),
                  })}
                  value={item.intensity}
                  onChange={(intensity) => setIntensity(item.emotion_id, intensity)}
                />
              </div>
            )
          })}
        </div>
      )}
    </fieldset>
  )
}

// Five dots that fill up to the chosen intensity, like a star rating.
function IntensityPicker({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (value: number) => void
}) {
  const { t } = useTranslation()
  return (
    <div role="radiogroup" aria-label={label} className="flex shrink-0 gap-1">
      {INTENSITIES.map((level) => (
        <button
          key={level}
          type="button"
          role="radio"
          aria-checked={value === level}
          aria-label={t('mentalHealth.entries.intensityLevel', { level })}
          onClick={() => onChange(level)}
          className="focus-visible:ring-brand-300 flex size-8 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:outline-none"
        >
          <span
            className={`size-4 rounded-full ${level <= value ? 'bg-brand-500' : 'bg-slate-200'}`}
          />
        </button>
      ))}
    </div>
  )
}

/** An entry's emotions as small chips, "Radost ●●●○○" style, for lists. */
export function EmotionChips({ emotions }: { emotions: PickedEmotionWithName[] }) {
  const { t } = useTranslation()
  return (
    <ul className="flex flex-wrap gap-1.5">
      {emotions.map((emotion) => (
        <li
          key={emotion.emotion_id}
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
            emotion.is_positive ? 'bg-green-50 text-green-800' : 'bg-rose-50 text-rose-800'
          }`}
          title={t('mentalHealth.entries.intensityLevel', { level: emotion.intensity })}
        >
          {emotionName(emotion, t)}
          <span aria-hidden="true" className="flex gap-0.5">
            {INTENSITIES.map((level) => (
              <span
                key={level}
                className={`size-1.5 rounded-full ${
                  level <= emotion.intensity ? 'bg-current' : 'bg-current opacity-20'
                }`}
              />
            ))}
          </span>
        </li>
      ))}
    </ul>
  )
}

type PickedEmotionWithName = PickedEmotion & { key: string; name: string; is_positive: boolean }
