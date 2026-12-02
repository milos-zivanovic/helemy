import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { useMe } from '../auth/useAuth'
import { errorMessage } from '../api/errors'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { SelectField } from '../components/SelectField'
import { StatTile } from '../components/StatTile'
import { useActiveHousehold, useMembers } from '../household/hooks'
import { useFormatters } from '../i18n/format'
import { calendarWeeks, currentMonth, isMonth, monthRange, shiftMonth, today } from '../lib/dates'
import { useDayScores } from '../mentalHealth/hooks'
import { SCORES, scoreTone } from '../mentalHealth/score'
import { dayUrl } from '../mentalHealth/urls'

// /mental-health/calendar?month=2026-11&user=3: a month of day scores, every day coloured by its
// score. The own calendar by default; with a shared household, a select shows another member's
// (only their scores: that is all the API shares).
export function MoodCalendarPage() {
  const { t } = useTranslation()
  const { formatMonth, formatNumber, weekdayNames, formatDay } = useFormatters()
  const { data: me } = useMe()
  const [searchParams, setSearchParams] = useSearchParams()
  const month = isMonth(searchParams.get('month')) ? searchParams.get('month')! : currentMonth()
  const userParam = Number(searchParams.get('user'))
  const userId = userParam || me?.id
  const isOwn = userId === me?.id

  const update = (changes: Record<string, string | null>) =>
    setSearchParams((params) => {
      for (const [key, value] of Object.entries(changes)) {
        if (value) params.set(key, value)
        else params.delete(key)
      }
      return params
    })

  // The grid shows 6 weeks, so it asks for all of them, not just the month's own days.
  const weeks = calendarWeeks(month)
  const days = useDayScores(weeks[0][0], weeks[5][6], userId)
  const scores = new Map((days.data ?? []).map((day) => [day.date, day.score]))
  const range = monthRange(month)
  const monthScores = (days.data ?? [])
    .filter((day) => day.date >= range.start && day.date <= range.end && day.score !== null)
    .map((day) => Number(day.score))
  const average = monthScores.length
    ? monthScores.reduce((sum, value) => sum + value, 0) / monthScores.length
    : null

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            aria-label={t('date.previousMonth')}
            onClick={() => update({ month: shiftMonth(month, -1) })}
          >
            ‹
          </Button>
          <span className="min-w-40 text-center font-medium capitalize">{formatMonth(month)}</span>
          <Button
            variant="secondary"
            aria-label={t('date.nextMonth')}
            onClick={() => update({ month: shiftMonth(month, 1) })}
          >
            ›
          </Button>
        </div>
        <MemberSelect
          value={userId}
          onChange={(id) => update({ user: id === me?.id ? null : String(id) })}
        />
      </div>

      {days.isError && <Alert tone="error">{errorMessage(days.error, t)}</Alert>}

      <dl className="grid grid-cols-2 gap-3 sm:w-md">
        <StatTile
          label={t('mentalHealth.calendar.average')}
          value={average === null ? '–' : formatNumber(Math.round(average * 10) / 10)}
        />
        <StatTile label={t('mentalHealth.calendar.ratedDays')} value={String(monthScores.length)} />
      </dl>

      <section
        className={`surface p-3 sm:p-5 ${days.isPlaceholderData ? 'opacity-60' : ''}`}
        aria-label={formatMonth(month)}
      >
        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {weekdayNames().map((name) => (
            <span key={name} className="pb-1 text-center text-xs font-medium text-slate-500">
              {name}
            </span>
          ))}
          {weeks.flat().map((day) => {
            const score = scores.get(day) ?? null
            const outside = day.slice(0, 7) !== month
            const label = `${formatDay(day)}: ${
              score === null ? t('mentalHealth.day.noScore') : formatNumber(Number(score))
            }`
            const content = (
              <>
                <span className={`text-xs ${day === today() ? 'font-bold' : ''}`}>
                  {Number(day.slice(8))}
                </span>
                <span className="text-sm font-semibold tabular-nums sm:text-base">
                  {score === null ? '' : formatNumber(Number(score))}
                </span>
              </>
            )
            const classes = `flex aspect-square flex-col items-center justify-center gap-0.5 rounded-lg sm:aspect-[4/3] ${
              score === null ? 'bg-slate-50 text-slate-500' : scoreTone(score)
            } ${outside ? 'opacity-40' : ''} ${day === today() ? 'ring-2 ring-brand-400' : ''}`
            // Own days open the day's page; another member's are only looked at.
            return isOwn ? (
              <Link
                key={day}
                to={dayUrl(day)}
                aria-label={label}
                className={`${classes} hover:opacity-80`}
              >
                {content}
              </Link>
            ) : (
              <span key={day} aria-label={label} role="img" className={classes}>
                {content}
              </span>
            )
          })}
        </div>
      </section>

      <Legend />
    </div>
  )
}

// The household's members, shown only when there is someone besides the user.
function MemberSelect({ value, onChange }: { value?: number; onChange: (id: number) => void }) {
  const { t } = useTranslation()
  const household = useActiveHousehold()
  const members = useMembers(household?.id ?? 0)
  if (!household || household.member_count < 2 || !members.data) return null

  return (
    <div className="w-56">
      <SelectField
        label={t('mentalHealth.calendar.member')}
        value={value ?? ''}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {members.data.map((member) => (
          <option key={member.id} value={member.id}>
            {member.full_name || member.email}
          </option>
        ))}
      </SelectField>
    </div>
  )
}

// What the colours mean: one swatch per score.
function Legend() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
      <span>{t('mentalHealth.calendar.legend')}</span>
      <span className="flex gap-1">
        {SCORES.map((score) => (
          <span
            key={score}
            className={`flex size-6 items-center justify-center rounded font-medium ${scoreTone(score)}`}
          >
            {score}
          </span>
        ))}
      </span>
    </div>
  )
}
