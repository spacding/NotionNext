// Shared cadence and display lifetime: weekly sync with one day of grace.
const DAY = 86400000
export const SNAPSHOT_MAX_AGE = 8 * DAY
export function freshSnapshot(snapshot, now = Date.now()) {
  const syncedAt = Date.parse(snapshot?.syncedAt)
  return Number.isFinite(syncedAt) && syncedAt <= now &&
    now - syncedAt <= SNAPSHOT_MAX_AGE && Array.isArray(snapshot?.posts)
}
export function syncWeek(value) {
  const t = new Date(value)
  if (!Number.isFinite(t.getTime())) return null
  const daysFromMonday = (t.getUTCDay() + 6) % 7
  return Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() - daysFromMonday)
}
