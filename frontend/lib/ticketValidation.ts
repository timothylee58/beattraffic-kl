import { blink } from './blink'
import { blinkRow } from './blinkRow'

export interface ScannedTicket {
  id: string
  from_station_id: string
  to_station_id: string
  fare: number
  status: string
  qr_code?: string
}

export async function lookupTicket(code: string) {
  if (code.startsWith('DEMO-')) return 'demo'
  const [row] = await blink.db.tickets.list({ where: { qr_code: code } })
  if (!row) return null
  const ticket = blinkRow<ScannedTicket>(row)
  return ticket.status === 'demo' ? 'demo' : ticket
}
