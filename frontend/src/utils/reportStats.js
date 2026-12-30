export const INCOMING_REPORT_STATUSES = [
  'SUBMITTED',
  'UNDER_VERIFICATION',
  'VERIFIED',
  'NEEDS_INFO',
]

export const TEAM_SENT_REPORT_STATUSES = [
  'TEAM_ASSIGNED',
  'DISPATCHED',
  'EN_ROUTE',
  'ARRIVED',
  'RESCUE_IN_PROGRESS',
]

export const CLOSED_REPORT_STATUSES = [
  'COMPLETED',
  'DUPLICATE',
  'REJECTED',
  'CANCELLED',
]

export function computePublicReportStats(reports = []) {
  const incoming = reports.filter((r) => INCOMING_REPORT_STATUSES.includes(r.status))
  const teamSent = reports.filter((r) => TEAM_SENT_REPORT_STATUSES.includes(r.status))
  const closed = reports.filter((r) => CLOSED_REPORT_STATUSES.includes(r.status))

  const submittedNew = incoming.filter((r) => ['SUBMITTED', 'UNDER_VERIFICATION'].includes(r.status)).length
  const verifiedWaiting = incoming.filter((r) => r.status === 'VERIFIED').length
  const needsInfo = incoming.filter((r) => r.status === 'NEEDS_INFO').length

  const assignedDispatched = teamSent.filter((r) => ['TEAM_ASSIGNED', 'DISPATCHED'].includes(r.status)).length
  const inFieldActive = teamSent.filter((r) => ['EN_ROUTE', 'ARRIVED', 'RESCUE_IN_PROGRESS'].includes(r.status)).length

  const completedCount = closed.filter((r) => r.status === 'COMPLETED').length
  const rejectedDupCancelled = closed.filter((r) => ['DUPLICATE', 'REJECTED', 'CANCELLED'].includes(r.status)).length

  const criticalCount = reports.filter((r) => (r.verified_severity ?? r.reported_severity ?? 0) >= 8).length
  const highCount = reports.filter((r) => {
    const s = r.verified_severity ?? r.reported_severity ?? 0
    return s >= 6 && s < 8
  }).length
  const moderateCount = reports.filter((r) => (r.verified_severity ?? r.reported_severity ?? 0) < 6).length

  const totalAffected = reports.reduce((acc, r) => acc + (Number(r.affected_people) || 0), 0)
  const totalInjured = reports.reduce((acc, r) => acc + (Number(r.injured_people) || 0), 0)
  const avgPriority =
    reports.length > 0
      ? (reports.reduce((acc, r) => acc + (Number(r.priority_score) || 0), 0) / reports.length).toFixed(1)
      : '0.0'

  const typeCounts = {}
  for (const r of reports) {
    const key = r.disaster_type || 'OTHER'
    typeCounts[key] = (typeCounts[key] || 0) + 1
  }
  const byType = Object.entries(typeCounts).sort((a, b) => b[1] - a[1])

  return {
    total: reports.length,
    incoming,
    teamSent,
    closed,
    submittedNew,
    verifiedWaiting,
    needsInfo,
    assignedDispatched,
    inFieldActive,
    completedCount,
    rejectedDupCancelled,
    criticalCount,
    highCount,
    moderateCount,
    totalAffected,
    totalInjured,
    avgPriority,
    byType,
  }
}
