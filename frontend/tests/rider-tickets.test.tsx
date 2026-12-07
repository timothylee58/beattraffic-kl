import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { TicketList } from '@/components/features/TicketList'

const { list } = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('@/lib/blink', () => ({ blink: { db: { tickets: { list } } } }))
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'rider-a' } }) }))
vi.mock('@/lib/stationCatalog', () => ({
  fetchStationCatalog: async () => ({ stations: [{ id: 'a', name: 'KL Sentral' }, { id: 'b', name: 'Pasar Seni' }] }),
}))

it('renders the signed-in rider’s SDK ticket with its stations, fare and demo QR', async () => {
  list.mockResolvedValue([{
    id: 'DEMO-test', userId: 'rider-a', fromStationId: 'a', toStationId: 'b',
    fare: 1.2, status: 'demo', qrCode: 'DEMO-NOT-VALID-FOR-TRAVEL-test', createdAt: '2026-12-01T12:00:00Z',
  }])
  const { container } = render(<TicketList />)
  expect(await screen.findByText('KL Sentral')).toBeVisible()
  expect(screen.getByText('Pasar Seni')).toBeVisible()
  expect(screen.getByText('RM 1.20')).toBeVisible()
  expect(screen.getByText('DEMO-test')).toBeVisible()
  expect(container.querySelector('svg[width="64"][height="64"] path')).toBeInTheDocument()
  expect(screen.queryByText('Invalid Date')).toBeNull()
  expect(list).toHaveBeenCalledWith({ where: { user_id: 'rider-a' }, orderBy: { created_at: 'desc' } })
})
