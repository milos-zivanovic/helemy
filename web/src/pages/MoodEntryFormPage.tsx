import { zodResolver } from '@hookform/resolvers/zod'
import type { TFunction } from 'i18next'
import { type ReactNode, useMemo } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { z } from 'zod'

import { errorMessage, showMutationError } from '../api/errors'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { ConfirmButton } from '../components/ConfirmButton'
import { FormDateField } from '../components/FormDateField'
import { TextAreaField } from '../components/TextAreaField'
import { TextField } from '../components/TextField'
import { TextLink } from '../components/TextLink'
import { isDay, today } from '../lib/dates'
import { requiredDate } from '../lib/dateSchemas'
import { EmotionPicker } from '../mentalHealth/EmotionPicker'
import {
  type MoodEntryInput,
  useCreateEntry,
  useDeleteEntry,
  useEntry,
  useUpdateEntry,
} from '../mentalHealth/hooks'
import { ScorePicker } from '../mentalHealth/ScorePicker'
import { dayUrl } from '../mentalHealth/urls'

// Like a Django Form class: the fields, their checks and messages. `score` starts as null (nothing
// picked yet) and must be a number by the time the form is sent.
const entrySchema = (t: TFunction) =>
  z.object({
    date: requiredDate(t),
    time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, t('validation.required')),
    score: z
      .number()
      .nullable()
      .refine((value) => value !== null, t('mentalHealth.validation.score'))
      .transform((value) => value as number),
    emotions: z.array(z.object({ emotion_id: z.number(), intensity: z.number() })),
    note: z.string().trim(),
  })
type EntryFormValues = z.input<ReturnType<typeof entrySchema>>

/** The current time as "HH:MM", what an <input type="time"> shows. */
function nowTime(): string {
  const now = new Date()
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

/** /mental-health/entries/new?date=2026-11-30 (default today) */
export function NewMoodEntryPage() {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  const param = searchParams.get('date')
  const date = isDay(param) ? param : today()
  const create = useCreateEntry()
  const navigate = useNavigate()

  return (
    <Card className="max-w-2xl" title={t('mentalHealth.entries.newTitle')}>
      <EntryForm
        defaultValues={{ date, time: nowTime(), score: null, emotions: [], note: '' }}
        onSubmit={async (values) => {
          await create.mutateAsync(values)
          void navigate(dayUrl(values.date))
        }}
      />
    </Card>
  )
}

/** /mental-health/entries/:id */
export function EditMoodEntryPage() {
  const { t } = useTranslation()
  const id = Number(useParams().id)
  const entry = useEntry(id)
  const update = useUpdateEntry(id)
  const remove = useDeleteEntry(id)
  const navigate = useNavigate()

  if (entry.isPending) return <p className="text-sm text-slate-600">{t('common.loading')}</p>
  if (entry.isError) {
    return (
      <Alert tone="error">
        {errorMessage(entry.error, t)}{' '}
        <TextLink to="/mental-health/day">{t('mentalHealth.entries.backToDay')}</TextLink>
      </Alert>
    )
  }

  const data = entry.data
  return (
    <Card className="max-w-2xl" title={t('mentalHealth.entries.editTitle')}>
      {remove.error && (
        <div className="mb-4">
          <Alert tone="error">{errorMessage(remove.error, t)}</Alert>
        </div>
      )}
      <EntryForm
        defaultValues={{
          date: data.date,
          time: data.time.slice(0, 5),
          score: data.score,
          emotions: (data.emotions ?? []).map(({ emotion_id, intensity }) => ({
            emotion_id,
            intensity,
          })),
          note: data.note ?? '',
        }}
        onSubmit={async (values) => {
          await update.mutateAsync(values)
          void navigate(dayUrl(values.date))
        }}
      >
        <ConfirmButton
          variant="danger"
          question={t('mentalHealth.entries.deleteConfirm')}
          disabled={remove.isPending}
          onConfirm={() =>
            remove.mutate(undefined, { onSuccess: () => void navigate(dayUrl(data.date)) })
          }
        >
          {t('common.delete')}
        </ConfirmButton>
      </EntryForm>
    </Card>
  )
}

function EntryForm({
  defaultValues,
  onSubmit,
  children,
}: {
  defaultValues: EntryFormValues
  onSubmit: (values: MoodEntryInput & { date: string }) => Promise<void>
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const schema = useMemo(() => entrySchema(t), [t])
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues })

  const submit = handleSubmit(async (values) => {
    try {
      await onSubmit(values)
    } catch (error) {
      showMutationError(setError, error, ['date', 'time', 'score', 'emotions', 'note'], t)
    }
  })

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {errors.root?.server && <Alert tone="error">{errors.root.server.message}</Alert>}
      <div className="grid grid-cols-2 gap-3 sm:w-md">
        <FormDateField control={control} name="date" label={t('mentalHealth.fields.date')} />
        <TextField
          type="time"
          label={t('mentalHealth.fields.time')}
          error={errors.time?.message}
          {...register('time')}
        />
      </div>
      {/* The pickers aren't plain inputs that register() could read, so a Controller connects
          them: it hands over the value and an onChange, like FormDateField does. */}
      <Controller
        control={control}
        name="score"
        render={({ field, fieldState }) => (
          <ScorePicker
            label={t('mentalHealth.fields.score')}
            value={field.value}
            onChange={field.onChange}
            error={fieldState.error?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="emotions"
        render={({ field, fieldState }) => (
          <div>
            <EmotionPicker value={field.value} onChange={field.onChange} />
            {fieldState.error && (
              <p className="mt-1 text-sm text-red-700">{fieldState.error.message}</p>
            )}
          </div>
        )}
      />
      <TextAreaField
        label={t('mentalHealth.fields.note')}
        placeholder={t('mentalHealth.entries.notePlaceholder')}
        error={errors.note?.message}
        {...register('note')}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? t('common.sending') : t('common.save')}
        </Button>
        {children}
      </div>
    </form>
  )
}
