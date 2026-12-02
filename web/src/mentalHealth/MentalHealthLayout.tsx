import { useTranslation } from 'react-i18next'
import { Outlet, useLocation } from 'react-router'

import { SectionHeader } from '../components/SectionHeader'

// Frame of the mental health section: a heading and tabs, the pages render in <Outlet />.
export function MentalHealthLayout() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const tabs = [
    // The entry form belongs to the day, so the "Day" tab stays active on it too.
    {
      to: '/mental-health/day',
      label: t('mentalHealth.tabs.day'),
      active: pathname.startsWith('/mental-health/day') || pathname.includes('/entries'),
    },
    { to: '/mental-health/calendar', label: t('mentalHealth.tabs.calendar') },
    { to: '/mental-health/stats', label: t('mentalHealth.tabs.stats') },
  ]

  return (
    <div className="flex flex-col gap-6">
      <SectionHeader title={t('mentalHealth.title')} tabs={tabs} />
      <Outlet />
    </div>
  )
}
