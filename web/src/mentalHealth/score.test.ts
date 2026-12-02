import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'

import { emotionName, scoreTone } from './score'

describe('scoreTone', () => {
  it('goes from red to green', () => {
    expect(scoreTone(1)).toContain('bg-red-500')
    expect(scoreTone('4.5')).toContain('bg-orange-500')
    expect(scoreTone('4.6')).toContain('bg-amber-400')
    expect(scoreTone(8)).toContain('bg-lime-500')
    expect(scoreTone(10)).toContain('bg-green-600')
  })

  it('is grey without a score', () => {
    expect(scoreTone(null)).toContain('bg-slate-100')
    expect(scoreTone(undefined)).toContain('bg-slate-100')
  })

  it('has a soft variant', () => {
    expect(scoreTone(1, 'soft')).toBe('bg-red-100 text-red-800')
  })
})

describe('emotionName', () => {
  // A stand-in for i18next's t: knows one key, otherwise returns defaultValue like the real one.
  const t = ((key: string, options?: { defaultValue?: string }) =>
    key === 'mentalHealth.emotions.joy'
      ? 'Joy'
      : (options?.defaultValue ?? key)) as unknown as TFunction

  it('translates a seeded emotion by its key', () => {
    expect(emotionName({ key: 'joy', name: 'Radost' }, t)).toBe('Joy')
  })

  it('falls back to the name of one added in the admin', () => {
    expect(emotionName({ key: 'nostalgia', name: 'Nostalgija' }, t)).toBe('Nostalgija')
  })
})
