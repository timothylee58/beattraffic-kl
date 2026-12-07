import { blink } from './blink'
import { blinkRow } from './blinkRow'
import type { TransitLineCode } from './transitData'

export interface DelayReport {
  id: string
  line: TransitLineCode
  severity: 'minor' | 'moderate' | 'severe'
  reported_at: string
}

const EXPIRY_MS = 30 * 60 * 1000  // 30 minutes

// ── Local fallback (no-auth path) ────────────────────────────────────────────
const LOCAL_KEY = 'beattraffic_delay_reports'

function readLocal(): DelayReport[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    if (!raw) return []
    const all: DelayReport[] = JSON.parse(raw)
    const cutoff = Date.now() - EXPIRY_MS
    return all.filter(r => new Date(r.reported_at).getTime() > cutoff)
  } catch {
    return []
  }
}

function writeLocal(reports: DelayReport[]) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(reports))
  } catch {
    // storage full — silently ignore
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Submit a crowd-sourced delay report for a line.
 * Signed-in riders share reports through Blink. Guest reports stay on this device.
 */
export async function submitDelayReport(
  line: TransitLineCode,
  severity: DelayReport['severity'],
  userId?: string,
): Promise<void> {
  const report: DelayReport = {
    id: crypto.randomUUID(),
    line,
    severity,
    reported_at: new Date().toISOString(),
  }

  if (userId) {
    await blink.db.delay_reports.create({ ...report, user_id: userId })
  } else {
    writeLocal([...readLocal(), report])
  }
}

export async function fetchActiveReports(line?: TransitLineCode): Promise<DelayReport[]> {
  const cutoff = Date.now() - EXPIRY_MS
  // The SDK double-encodes colons in filter values. Query the UTC date, then apply the exact window.
  const date = new Date(cutoff).toISOString().slice(0, 10)
  const where = { ...(line && { line }), reported_at: { gte: date } }
  const limit = 100
  const reports: DelayReport[] = []
  for (let offset = 0; ; offset += limit) {
    const rows = await blink.db.delay_reports.list({ where, orderBy: { reported_at: 'desc' }, limit, offset })
    const recent = rows.map(blinkRow<DelayReport>).filter(row => Date.parse(row.reported_at) >= cutoff)
    reports.push(...recent)
    if (rows.length < limit || recent.length < rows.length) return reports
  }
}

/** Counts of active reports per line, for display in the panel. */
export type ReportCounts = Partial<Record<TransitLineCode, number>>

export async function fetchReportCounts(includeShared: boolean): Promise<ReportCounts> {
  const reports = includeShared ? await fetchActiveReports() : readLocal()
  const counts: ReportCounts = {}
  for (const r of reports) {
    counts[r.line] = (counts[r.line] ?? 0) + 1
  }
  return counts
}
