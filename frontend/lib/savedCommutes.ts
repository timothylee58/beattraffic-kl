import { blink } from './blink'
import { blinkRow } from './blinkRow'

export interface SavedCommute {
  id: string
  label: string
  from_station_id: string
  from_name: string
  to_station_id: string
  to_name: string
  created_at: string
}

const LS_KEY = 'beattraffic_saved_commutes'

function localLoad(): SavedCommute[] {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || '[]')
  } catch {
    return []
  }
}

function localSave(items: SavedCommute[]) {
  localStorage.setItem(LS_KEY, JSON.stringify(items))
}

export async function listSavedCommutes(userId?: string): Promise<SavedCommute[]> {
  if (!userId) return localLoad()
  const rows = await blink.db.saved_commutes.list({
    where: { user_id: userId },
    orderBy: { created_at: 'desc' },
  })
  return rows.map(blinkRow<SavedCommute>)
}

export async function saveCommute(
  commute: Omit<SavedCommute, 'id' | 'created_at'>,
  userId?: string
): Promise<SavedCommute> {
  const item = { ...commute, id: crypto.randomUUID(), created_at: new Date().toISOString() }
  if (userId) {
    const created = await blink.db.saved_commutes.create({ ...item, user_id: userId })
    return blinkRow<SavedCommute>(created)
  }
  localSave([item, ...localLoad()])
  return item
}

export async function deleteSavedCommute(id: string, userId?: string): Promise<void> {
  if (userId) {
    await blink.db.saved_commutes.delete(id)
    return
  }
  localSave(localLoad().filter(c => c.id !== id))
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (!('Notification' in window)) return false
  if (Notification.permission === 'granted') return true
  const result = await Notification.requestPermission()
  return result === 'granted'
}

export function fireDelayNotification(commute: SavedCommute, delayMin: number) {
  if (Notification.permission !== 'granted') return
  new Notification(`Delay on your commute: ${commute.label}`, {
    body: `Expected +${delayMin} min delay on ${commute.from_name} → ${commute.to_name}. Consider leaving earlier.`,
    icon: '/favicon.ico',
    tag: `commute-delay-${commute.id}`,
  })
}
