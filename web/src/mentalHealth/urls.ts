import { today } from '../lib/dates'

/** The URL of a day's page: today without a parameter, like the nutrition diary. */
export const dayUrl = (date: string) =>
  date === today() ? '/mental-health/day' : `/mental-health/day?date=${date}`
