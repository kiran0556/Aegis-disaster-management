import { FileText, Clock, Radio, CheckCircle2, Users, AlertTriangle } from 'lucide-react'
import { KpiCard, Card } from './index'
import { computePublicReportStats } from '../../utils/reportStats'

/** Summary KPI tiles & breakdown bar for citizen-submitted public disaster reports. */
export default function PublicReportStats({ reports = [], filteredCount = null }) {
  const s = computePublicReportStats(reports)
  const totalSafe = s.total || 1

  const incomingPct = Math.round((s.incoming.length / totalSafe) * 100)
  const teamSentPct = Math.round((s.teamSent.length / totalSafe) * 100)
  const completedPct = Math.round((s.completedCount / totalSafe) * 100)
  const closedOtherPct = Math.max(0, 100 - incomingPct - teamSentPct - completedPct)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total Public Reports"
          value={s.total}
          icon={FileText}
          variant="brown"
          subtitle={`Avg AI priority ${s.avgPriority} · ${s.criticalCount} critical`}
          delay={0}
        />
        <KpiCard
          title="Incoming Queue"
          value={s.incoming.length}
          icon={Clock}
          variant="gold"
          subtitle={`${s.submittedNew} new · ${s.verifiedWaiting} verified${s.needsInfo ? ` · ${s.needsInfo} info` : ''}`}
          delay={40}
        />
        <KpiCard
          title="Team Sent / Active"
          value={s.teamSent.length}
          icon={Radio}
          variant="orange"
          subtitle={`${s.assignedDispatched} dispatched · ${s.inFieldActive} en-route/rescuing`}
          delay={80}
        />
        <KpiCard
          title="Completed & Closed"
          value={s.closed.length}
          icon={CheckCircle2}
          variant="cream"
          subtitle={`${s.completedCount} rescued · ${s.rejectedDupCancelled} dup/rejected/cancelled`}
          delay={120}
        />
      </div>

      <Card
        title="Public Reports Statistics & Breakdown"
        subtitle={
          filteredCount !== null
            ? `Showing ${filteredCount} filtered report${filteredCount === 1 ? '' : 's'} out of ${s.total} total citizen reports`
            : `Live distribution across ${s.total} citizen report${s.total === 1 ? '' : 's'}`
        }
      >
        <div className="p-4 grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
          {/* Pipeline Breakdown */}
          <div className="aegis-surface-cream p-3.5 space-y-2.5">
            <div className="flex items-center justify-between font-extrabold text-[#5B1A03] uppercase tracking-wider text-[11px]">
              <span>Response Pipeline</span>
              <span>{s.total} total</span>
            </div>
            <div className="w-full h-3 rounded-full overflow-hidden flex border border-[#FFC15C] bg-[#FFFFFF]">
              {s.total > 0 && (
                <>
                  {s.incoming.length > 0 && (
                    <div
                      style={{ width: `${(s.incoming.length / s.total) * 100}%` }}
                      className="bg-[#FFC15C] h-full"
                      title={`Incoming: ${s.incoming.length}`}
                    />
                  )}
                  {s.teamSent.length > 0 && (
                    <div
                      style={{ width: `${(s.teamSent.length / s.total) * 100}%` }}
                      className="bg-[#EE7022] h-full"
                      title={`Team Sent: ${s.teamSent.length}`}
                    />
                  )}
                  {s.completedCount > 0 && (
                    <div
                      style={{ width: `${(s.completedCount / s.total) * 100}%` }}
                      className="bg-[#FFF4D2] h-full"
                      title={`Completed: ${s.completedCount}`}
                    />
                  )}
                  {s.rejectedDupCancelled > 0 && (
                    <div
                      style={{ width: `${(s.rejectedDupCancelled / s.total) * 100}%` }}
                      className="bg-[#FFFFFF] h-full"
                      title={`Dup/Rejected/Cancelled: ${s.rejectedDupCancelled}`}
                    />
                  )}
                </>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] font-bold text-[#5B1A03]">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FFC15C] border border-[#EE7022] inline-block" />
                Incoming: {s.incoming.length} ({s.total ? incomingPct : 0}%)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#EE7022] inline-block" />
                Team Sent: {s.teamSent.length} ({s.total ? teamSentPct : 0}%)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FFF4D2] border border-[#FFC15C] inline-block" />
                Rescued: {s.completedCount} ({s.total ? completedPct : 0}%)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FFFFFF] border border-[#FFC15C] inline-block" />
                Closed Other: {s.rejectedDupCancelled} ({s.total ? closedOtherPct : 0}%)
              </span>
            </div>
          </div>

          {/* Severity & Impact */}
          <div className="aegis-surface-cream p-3.5 space-y-2.5">
            <div className="flex items-center justify-between font-extrabold text-[#5B1A03] uppercase tracking-wider text-[11px]">
              <span className="flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-[#EE7022]" /> Severity & Casualties
              </span>
              <span className="flex items-center gap-1 text-[#EE7022]">
                <Users className="w-3.5 h-3.5" /> {s.totalAffected.toLocaleString()} affected
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-[#EE7022] text-[#FFFFFF] rounded-xl p-2">
                <p className="text-[10px] font-bold uppercase">Critical (8+)</p>
                <p className="text-base font-extrabold">{s.criticalCount}</p>
              </div>
              <div className="bg-[#FFC15C] text-[#5B1A03] rounded-xl p-2 border border-[#EE7022]">
                <p className="text-[10px] font-bold uppercase">High (6–7.9)</p>
                <p className="text-base font-extrabold">{s.highCount}</p>
              </div>
              <div className="bg-[#FFFFFF] text-[#5B1A03] rounded-xl p-2 border border-[#FFC15C]">
                <p className="text-[10px] font-bold uppercase">Mod (&lt;6)</p>
                <p className="text-base font-extrabold">{s.moderateCount}</p>
              </div>
            </div>
            <p className="text-[11px] font-bold text-[#5B1A03]">
              Reported Injured: <span className="text-[#EE7022]">{s.totalInjured.toLocaleString()}</span> · Avg AI Priority:{' '}
              <span className="text-[#EE7022]">{s.avgPriority}/100</span>
            </p>
          </div>

          {/* Disaster Type Counts */}
          <div className="aegis-surface-cream p-3.5 space-y-2">
            <p className="font-extrabold text-[#5B1A03] uppercase tracking-wider text-[11px]">
              Reports by Disaster Type
            </p>
            {s.byType.length === 0 ? (
              <p className="text-[11px] text-[#5B1A03]">No disaster reports submitted yet.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {s.byType.map(([dtype, count]) => (
                  <span
                    key={dtype}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FFFFFF] border border-[#FFC15C] text-[11px] font-bold text-[#5B1A03]"
                  >
                    <span>{dtype.replace(/_/g, ' ')}</span>
                    <span className="px-1.5 py-0.5 rounded-full bg-[#FFC15C] text-[#5B1A03] font-extrabold text-[10px]">
                      {count}
                    </span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </Card>
    </div>
  )
}
