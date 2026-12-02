import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'

import { useMe } from '../auth/useAuth'
import { errorMessage } from '../api/errors'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { DateField } from '../components/DateField'
import { StatTile } from '../components/StatTile'
import { useFormatters } from '../i18n/format'
import { currentMonth, fullMonth, isDay, monthRange, shiftDay, shiftMonth } from '../lib/dates'
import { type MoodStats, useDayScores, useMoodStats } from '../mentalHealth/hooks'
import { emotionName, scoreTone } from '../mentalHealth/score'

const MAX_DAYS = 366 // the API's limit for one period

// /mental-health/stats?start=2026-11-01&end=2026-11-30 (default: this month): the user's own mood
// in a period. Everything here is private; other members never see it.
export function MoodStatsPage() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const thisMonth = monthRange(currentMonth())
  const start = isDay(searchParams.get('start')) ? searchParams.get('start')! : thisMonth.start
  const end = isDay(searchParams.get('end')) ? searchParams.get('end')! : thisMonth.end
  // The API refuses a reversed or longer than a year period; say so here instead of asking.
  const tooLong = shiftDay(start, MAX_DAYS - 1) < end
  const valid = start <= end && !tooLong

  const setPeriod = (period: { start: string; end: string }) => setSearchParams(period)
  const stats = useMoodStats(start, end)

  return (
    <div className="flex flex-col gap-6">
      <PeriodPicker start={start} end={end} onChange={setPeriod} />
      {!valid && (
        <Alert tone="error">
          {tooLong ? t('mentalHealth.stats.tooLong') : t('validation.endBeforeStart')}
        </Alert>
      )}
      {valid && stats.isError && <Alert tone="error">{errorMessage(stats.error, t)}</Alert>}
      {valid && stats.isPending && <p className="text-sm text-slate-600">{t('common.loading')}</p>}
      {valid && stats.data && (
        <div className={`flex flex-col gap-6 ${stats.isPlaceholderData ? 'opacity-60' : ''}`}>
          <Summary stats={stats.data} />
          <Trend start={start} end={end} />
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            <Emotions stats={stats.data} />
            <div className="flex flex-col gap-6">
              <Weekdays stats={stats.data} />
              <Training stats={stats.data} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// Two dates and, for a whole calendar month, a stepper to the month before / after.
function PeriodPicker({
  start,
  end,
  onChange,
}: {
  start: string
  end: string
  onChange: (period: { start: string; end: string }) => void
}) {
  const { t } = useTranslation()
  const { formatMonth } = useFormatters()
  const month = fullMonth(start, end)

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="grid w-full grid-cols-2 gap-3 sm:w-md">
        <DateField
          label={t('finances.categories.startDate')}
          value={start}
          onChange={(value) => value && onChange({ start: value, end })}
        />
        <DateField
          label={t('finances.categories.endDate')}
          value={end}
          onChange={(value) => value && onChange({ start, end: value })}
        />
      </div>
      {month && (
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            aria-label={t('date.previousMonth')}
            onClick={() => onChange(monthRange(shiftMonth(month, -1)))}
          >
            ‹
          </Button>
          <span className="min-w-32 text-center text-sm font-medium capitalize">
            {formatMonth(month)}
          </span>
          <Button
            variant="secondary"
            aria-label={t('date.nextMonth')}
            onClick={() => onChange(monthRange(shiftMonth(month, 1)))}
          >
            ›
          </Button>
        </div>
      )}
    </div>
  )
}

function Summary({ stats }: { stats: MoodStats }) {
  const { t } = useTranslation()
  const { formatNumber } = useFormatters()
  return (
    <dl className="grid grid-cols-3 gap-3">
      <StatTile
        label={t('mentalHealth.stats.average')}
        value={stats.average_score === null ? '–' : formatNumber(Number(stats.average_score))}
      />
      <StatTile label={t('mentalHealth.stats.ratedDays')} value={String(stats.days_count)} />
      <StatTile label={t('mentalHealth.stats.entries')} value={String(stats.entries_count)} />
    </dl>
  )
}

// Every day of the period as a column as tall as its score: the mood's course at a glance. Plain
// HTML (no chart library): each column's height is just a percentage.
function Trend({ start, end }: { start: string; end: string }) {
  const { t } = useTranslation()
  const { formatShortDate, formatNumber } = useFormatters()
  const { data: me } = useMe()
  const days = useDayScores(start, end, me?.id)
  if (!days.data) return null

  const scores = new Map(days.data.map((day) => [day.date, Number(day.score)]))
  const all: string[] = []
  for (let day = start; day <= end; day = shiftDay(day, 1)) all.push(day)

  return (
    <Card title={t('mentalHealth.stats.trend')}>
      {days.data.length === 0 ? (
        <p className="text-sm text-slate-600">{t('mentalHealth.stats.noData')}</p>
      ) : (
        <>
          <div className="flex h-40 items-end gap-px sm:gap-0.5" role="list">
            {all.map((day) => {
              const score = scores.get(day)
              const label = `${formatShortDate(day)}: ${
                score === undefined ? '–' : formatNumber(score)
              }`
              return (
                <div
                  key={day}
                  role="listitem"
                  aria-label={label}
                  title={label}
                  className="flex h-full min-w-0 flex-1 items-end"
                >
                  {score !== undefined && (
                    <div
                      className={`w-full rounded-t-sm ${scoreTone(score)}`}
                      style={{ height: `${score * 10}%` }}
                    />
                  )}
                </div>
              )
            })}
          </div>
          <div className="mt-1 flex justify-between text-xs text-slate-500">
            <span>{formatShortDate(start)}</span>
            <span>{formatShortDate(end)}</span>
          </div>
        </>
      )}
    </Card>
  )
}

// The emotions by how often they came up, with their average intensity.
function Emotions({ stats }: { stats: MoodStats }) {
  const { t } = useTranslation()
  const { formatNumber } = useFormatters()
  const max = Math.max(...stats.emotions.map((emotion) => emotion.count), 1)

  return (
    <Card title={t('mentalHealth.stats.emotions')}>
      {stats.emotions.length === 0 ? (
        <p className="text-sm text-slate-600">{t('mentalHealth.stats.noData')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {stats.emotions.map((emotion) => (
            <li key={emotion.id} className="flex flex-col gap-1">
              <span className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">{emotionName(emotion, t)}</span>
                <span className="shrink-0 text-xs text-slate-500 tabular-nums">
                  {t('mentalHealth.stats.emotionCount', {
                    count: emotion.count,
                    intensity: formatNumber(Number(emotion.average_intensity)),
                  })}
                </span>
              </span>
              <span className="h-2 overflow-hidden rounded-full bg-slate-100">
                <span
                  className={`block h-full rounded-full ${
                    emotion.is_positive ? 'bg-green-500' : 'bg-rose-400'
                  }`}
                  style={{ width: `${(emotion.count / max) * 100}%` }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// The average score per weekday, Monday first.
function Weekdays({ stats }: { stats: MoodStats }) {
  const { t } = useTranslation()
  const { weekdayNames, formatNumber } = useFormatters()
  const names = weekdayNames()

  return (
    <Card title={t('mentalHealth.stats.weekdays')}>
      <ul className="flex flex-col gap-1.5">
        {stats.weekdays.map((day) => (
          <li key={day.weekday} className="flex items-center gap-3 text-sm">
            <span className="w-10 shrink-0 text-slate-600 capitalize">
              {names[day.weekday - 1]}
            </span>
            <span className="h-5 flex-1 overflow-hidden rounded bg-slate-100">
              {day.average_score !== null && (
                <span
                  className={`block h-full rounded ${scoreTone(day.average_score)}`}
                  style={{ width: `${Number(day.average_score) * 10}%` }}
                />
              )}
            </span>
            <span className="w-10 shrink-0 text-right font-medium tabular-nums">
              {day.average_score === null ? '–' : formatNumber(Number(day.average_score))}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

// Days with a training of the user against days without one.
function Training({ stats }: { stats: MoodStats }) {
  const { t } = useTranslation()
  const { formatNumber } = useFormatters()
  const value = (summary: MoodStats['with_training']) =>
    summary.average_score === null ? '–' : formatNumber(Number(summary.average_score))

  return (
    <Card title={t('mentalHealth.stats.training')}>
      <dl className="grid grid-cols-2 gap-3">
        <StatTile
          label={t('mentalHealth.stats.withTraining', { count: stats.with_training.days_count })}
          value={value(stats.with_training)}
        />
        <StatTile
          label={t('mentalHealth.stats.withoutTraining', {
            count: stats.without_training.days_count,
          })}
          value={value(stats.without_training)}
        />
      </dl>
    </Card>
  )
}
