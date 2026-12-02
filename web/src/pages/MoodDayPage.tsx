import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { errorMessage } from '../api/errors'
import { Alert } from '../components/Alert'
import { Button, LinkButton } from '../components/Button'
import { Card } from '../components/Card'
import { Icon } from '../components/Icon'
import { TextAreaField } from '../components/TextAreaField'
import { useFormatters } from '../i18n/format'
import { isDay, shiftDay, today } from '../lib/dates'
import { EmotionChips } from '../mentalHealth/EmotionPicker'
import { type MoodEntry, type OwnDay, useOwnDay, useSetDay } from '../mentalHealth/hooks'
import { ScorePicker } from '../mentalHealth/ScorePicker'
import { scoreLabel, scoreTone } from '../mentalHealth/score'

// /mental-health/day?date=2026-11-30: the logged-in user's own day (default today): its score and
// note, and the moments ("entries") it is made of.
export function MoodDayPage() {
  const { t } = useTranslation()
  const { formatDay } = useFormatters()
  const [searchParams, setSearchParams] = useSearchParams()
  const param = searchParams.get('date')
  const date = isDay(param) ? param : today()
  const goTo = (day: string) => setSearchParams(day === today() ? {} : { date: day })
  const day = useOwnDay(date)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            aria-label={t('mentalHealth.day.previous')}
            onClick={() => goTo(shiftDay(date, -1))}
          >
            ‹
          </Button>
          <span className="min-w-48 text-center font-medium capitalize">{formatDay(date)}</span>
          <Button
            variant="secondary"
            aria-label={t('mentalHealth.day.next')}
            onClick={() => goTo(shiftDay(date, 1))}
          >
            ›
          </Button>
        </div>
        {date !== today() && (
          <Button variant="secondary" onClick={() => goTo(today())}>
            {t('date.today')}
          </Button>
        )}
      </div>

      {day.isError && <Alert tone="error">{errorMessage(day.error, t)}</Alert>}
      {day.isPending && <p className="text-sm text-slate-600">{t('common.loading')}</p>}
      {day.data && (
        // While another day loads the previous one stays (dimmed), so the page doesn't jump.
        <div
          className={`grid grid-cols-1 items-start gap-6 lg:grid-cols-5 ${
            day.isPlaceholderData ? 'opacity-60' : ''
          }`}
        >
          {/* key: another day starts the editors over (closed picker, its own note) */}
          <DaySummary key={date} day={day.data} />
          <Entries day={day.data} />
        </div>
      )}
    </div>
  )
}

// The day's score: the entries' average until the user picks one; then a way back to the average.
function DaySummary({ day }: { day: OwnDay }) {
  const { t } = useTranslation()
  const { formatNumber } = useFormatters()
  const setDay = useSetDay(day.date)
  const [picking, setPicking] = useState(false)
  const [note, setNote] = useState(day.note)
  const score = day.score === null ? null : Number(day.score)
  // A PUT always carries the score: keep a manual one, otherwise leave it to the average (null).
  const keptScore = day.is_manual ? day.score : null

  return (
    <Card title={t('mentalHealth.day.summary')} className="lg:col-span-2">
      <div className="flex flex-col gap-5">
        {setDay.error && <Alert tone="error">{errorMessage(setDay.error, t)}</Alert>}
        <div className="flex items-center gap-4">
          <span
            className={`flex size-20 shrink-0 items-center justify-center rounded-2xl text-3xl font-semibold tabular-nums ${scoreTone(day.score)}`}
          >
            {score === null ? '–' : formatNumber(score)}
          </span>
          <div className="min-w-0">
            <p className="font-medium">
              {score === null ? t('mentalHealth.day.noScore') : scoreLabel(score, t)}
            </p>
            <p className="text-sm text-slate-500">
              {day.is_manual
                ? t('mentalHealth.day.manual')
                : day.entries.length > 0
                  ? t('mentalHealth.day.average', { count: day.entries.length })
                  : t('mentalHealth.day.noEntries')}
            </p>
          </div>
        </div>

        {picking ? (
          <div className="flex flex-col gap-2">
            <ScorePicker
              label={t('mentalHealth.day.pick')}
              value={day.is_manual && score !== null ? Math.round(score) : null}
              onChange={(value) =>
                setDay.mutate({ score: String(value) }, { onSuccess: () => setPicking(false) })
              }
            />
            <Button variant="secondary" className="self-start" onClick={() => setPicking(false)}>
              {t('common.cancel')}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setPicking(true)}>
              {t('mentalHealth.day.change')}
            </Button>
            {day.is_manual && day.average !== null && (
              <Button
                variant="secondary"
                disabled={setDay.isPending}
                onClick={() => setDay.mutate({ score: null })}
              >
                {t('mentalHealth.day.backToAverage', {
                  average: formatNumber(Number(day.average)),
                })}
              </Button>
            )}
          </div>
        )}
        <p className="text-xs text-slate-500">{t('mentalHealth.day.rule')}</p>

        <form
          className="flex flex-col gap-2 border-t border-slate-100 pt-4"
          onSubmit={(event) => {
            event.preventDefault() // a plain form: no reload, the mutation sends it
            setDay.mutate({ score: keptScore, note })
          }}
        >
          <TextAreaField
            label={t('mentalHealth.day.note')}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <Button
            type="submit"
            variant="secondary"
            className="self-start"
            disabled={setDay.isPending || note === day.note}
          >
            {t('mentalHealth.day.saveNote')}
          </Button>
        </form>
      </div>
    </Card>
  )
}

function Entries({ day }: { day: OwnDay }) {
  const { t } = useTranslation()
  return (
    <Card
      title={t('mentalHealth.entries.title')}
      className="lg:col-span-3"
      action={
        <LinkButton to={`/mental-health/entries/new?date=${day.date}`}>
          <Icon name="plus" className="size-4" />
          {t('mentalHealth.entries.new')}
        </LinkButton>
      }
    >
      {day.entries.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">{t('mentalHealth.entries.empty')}</p>
      ) : (
        <ol className="-mx-2 flex flex-col">
          {day.entries.map((entry) => (
            <li key={entry.id}>
              <EntryRow entry={entry} />
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}

// One moment of the day: time, score, emotions and note; opens the entry for editing.
function EntryRow({ entry }: { entry: MoodEntry }) {
  return (
    <Link
      to={`/mental-health/entries/${entry.id}`}
      className="flex gap-3 rounded-lg px-2 py-3 hover:bg-slate-50"
    >
      <span className="w-12 shrink-0 pt-1.5 text-sm text-slate-500 tabular-nums">
        {entry.time.slice(0, 5)}
      </span>
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-lg text-sm font-semibold tabular-nums ${scoreTone(entry.score)}`}
      >
        {entry.score}
      </span>
      <span className="flex min-w-0 flex-col gap-1.5 pt-1">
        {/* `emotions` and `note` may be left out of a write, so the schema marks them optional */}
        {entry.emotions?.length ? <EmotionChips emotions={entry.emotions} /> : null}
        {entry.note && <span className="text-sm break-words text-slate-600">{entry.note}</span>}
      </span>
    </Link>
  )
}
