import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from '../api/client'
import { unwrap } from '../api/errors'
import type { components } from '../api/schema'

// Every key of this section starts with 'mental-health'. A write invalidates the whole prefix: a
// new entry changes the day (its average), the calendar and the statistics at once.
const MENTAL_HEALTH = 'mental-health'

export type Emotion = components['schemas']['Emotion']
export type MoodEntry = components['schemas']['MoodEntry']
export type MoodEntryInput = components['schemas']['MoodEntryRequest']
export type EntryEmotion = components['schemas']['EntryEmotion']
export type OwnDay = components['schemas']['OwnDay']
export type DayScore = components['schemas']['MoodDayList']
export type MoodStats = components['schemas']['Stats']

function useInvalidate() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: [MENTAL_HEALTH] })
}

/** The global emotions (21 by default, edited in the admin). */
export function useEmotions() {
  return useQuery({
    queryKey: [MENTAL_HEALTH, 'emotions'],
    queryFn: async () => unwrap(await api.GET('/api/mental-health/emotions/')),
    staleTime: 30 * 60_000, // reference data, changes only in the admin
  })
}

/** The logged-in user's own day: its score, note and entries. */
export function useOwnDay(date: string) {
  return useQuery({
    queryKey: [MENTAL_HEALTH, 'day', date],
    queryFn: async () =>
      unwrap(await api.GET('/api/mental-health/days/{date}/', { params: { path: { date } } })),
    placeholderData: keepPreviousData, // the previous day stays on screen while the next one loads
  })
}

/** Day scores of the household in a period (all members, or one with `user`). */
export function useDayScores(start: string, end: string, user?: number) {
  const query = { start_date: start, end_date: end, ...(user ? { user } : {}) }
  return useQuery({
    queryKey: [MENTAL_HEALTH, 'days', query],
    queryFn: async () => unwrap(await api.GET('/api/mental-health/days/', { params: { query } })),
    placeholderData: keepPreviousData,
  })
}

/** Sets the day's score by hand (a number) or hands it back to the entries' average (null). */
export function useSetDay(date: string) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (body: { score: string | null; note?: string }) =>
      unwrap(
        await api.PUT('/api/mental-health/days/{date}/', { params: { path: { date } }, body }),
      ),
    onSuccess: invalidate,
  })
}

export function useEntry(id: number) {
  return useQuery({
    queryKey: [MENTAL_HEALTH, 'entry', id],
    queryFn: async () =>
      unwrap(await api.GET('/api/mental-health/entries/{id}/', { params: { path: { id } } })),
  })
}

export function useCreateEntry() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (body: MoodEntryInput) =>
      unwrap(await api.POST('/api/mental-health/entries/', { body })),
    onSuccess: invalidate,
  })
}

export function useUpdateEntry(id: number) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (body: MoodEntryInput) =>
      unwrap(await api.PUT('/api/mental-health/entries/{id}/', { params: { path: { id } }, body })),
    onSuccess: invalidate,
  })
}

export function useDeleteEntry(id: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () =>
      unwrap(await api.DELETE('/api/mental-health/entries/{id}/', { params: { path: { id } } })),
    // Only mark as stale: the open edit page would otherwise refetch the deleted entry (404).
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: [MENTAL_HEALTH], refetchType: 'none' }),
  })
}

/** The user's own statistics for a period. */
export function useMoodStats(start: string, end: string) {
  const query = { start_date: start, end_date: end }
  return useQuery({
    queryKey: [MENTAL_HEALTH, 'stats', query],
    queryFn: async () => unwrap(await api.GET('/api/mental-health/stats/', { params: { query } })),
    placeholderData: keepPreviousData,
  })
}
