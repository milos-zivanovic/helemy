import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { SCORES, scoreLabel, scoreTone } from './score'

/**
 * A 1-10 score as a row of ten buttons. They are real radio inputs (one name, ten values), so the
 * keyboard and screen readers treat them as one choice, like a Django RadioSelect; only the look is
 * custom. The chosen number takes its score's colour; the word under the row says what it means.
 */
export function ScorePicker({
  label,
  value,
  onChange,
  error,
}: {
  label: string
  value: number | null
  onChange: (score: number) => void
  error?: string
}) {
  const { t } = useTranslation()
  const name = useId()

  return (
    // A container query (@container / @md:): ten in a row only when the picker itself is wide
    // enough (28rem), not when the screen is. In the day's narrow card it stays two rows of five,
    // in the full-width entry form one row. `sm:` would look at the screen and cram the card.
    <fieldset className="@container flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium text-slate-700">{label}</legend>
      <div className="grid grid-cols-5 gap-1.5 @md:grid-cols-10">
        {SCORES.map((score) => (
          <label
            key={score}
            className={`has-focus-visible:ring-brand-300 flex h-11 cursor-pointer items-center justify-center rounded-lg text-base font-semibold tabular-nums transition-colors has-focus-visible:ring-2 ${
              value === score
                ? scoreTone(score)
                : 'bg-slate-50 text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={score}
              checked={value === score}
              onChange={() => onChange(score)}
              className="sr-only"
            />
            {score}
          </label>
        ))}
      </div>
      <p className="h-5 text-sm text-slate-600" aria-live="polite">
        {value !== null ? scoreLabel(value, t) : ''}
      </p>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </fieldset>
  )
}
