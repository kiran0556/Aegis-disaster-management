import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'

function AnimatedValue({ value }) {
  const rawStr = value === null || value === undefined ? '—' : String(value)
  const match = rawStr.match(/^([^0-9.-]*)(-?[\d,]+(?:\.\d+)?)(.*)$/)
  const target = match ? parseFloat(match[2].replace(/,/g, '')) : NaN
  const isAnimatable = Boolean(match && !Number.isNaN(target))

  const [animated, setAnimated] = useState(rawStr)
  const rafRef = useRef(null)

  useEffect(() => {
    if (!isAnimatable) return
    const parsed = rawStr.match(/^([^0-9.-]*)(-?[\d,]+(?:\.\d+)?)(.*)$/)
    if (!parsed) return

    const [, prefix, numPart, suffix] = parsed
    const decimals = (numPart.split('.')[1] || '').length
    const hasCommas = numPart.includes(',')
    const duration = 500
    const start = performance.now()

    const tick = (now) => {
      const progress = Math.min((now - start) / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      const current = target * eased
      const formatted = decimals > 0 ? current.toFixed(decimals) : Math.round(current).toString()

      const finalNum = hasCommas
        ? Number(formatted).toLocaleString(undefined, {
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
          })
        : formatted

      setAnimated(`${prefix}${finalNum}${suffix}`)
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick)
      } else {
        setAnimated(rawStr)
      }
    }

    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [rawStr, isAnimatable, target])

  return <>{isAnimatable ? animated : rawStr}</>
}

/** Reusable KPI card using strict 5-color palette. */
export function KpiCard({ title, value, subtitle, icon: Icon, variant = 'cream', delay = 0 }) {
  const iconBoxStyles = {
    orange: 'bg-[#EE7022] text-[#FFFFFF] border-[#EE7022]',
    gold:   'bg-[#FFC15C] text-[#5B1A03] border-[#FFC15C]',
    brown:  'bg-[#FFF4D2] text-[#EE7022] border-[#FFC15C]',
    cream:  'bg-[#FFF4D2] text-[#5B1A03] border-[#FFC15C]',
  }

  const badgeStyle = iconBoxStyles[variant] || iconBoxStyles.cream

  return (
    <div
      style={{ animationDelay: `${delay}ms` }}
      className="aegis-card aegis-card-hover p-5 animate-fade-up"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-[#5B1A03] truncate">{title}</p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#5B1A03] mt-1.5 tracking-tight">
            <AnimatedValue value={value} />
          </p>
          {subtitle && (
            <p className="text-xs font-medium text-[#EE7022] mt-1 truncate">{subtitle}</p>
          )}
        </div>
        {Icon && (
          <div className={`w-11 h-11 rounded-xl border flex items-center justify-center flex-shrink-0 ${badgeStyle}`}>
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>
    </div>
  )
}

/** Priority badge with icon + text label (never color-only). */
export function PriorityBadge({ priority }) {
  const map = {
    CRITICAL: { cls: 'badge-critical', label: 'CRITICAL' },
    HIGH:     { cls: 'badge-high', label: 'HIGH' },
    MEDIUM:   { cls: 'badge-medium', label: 'MEDIUM' },
    LOW:      { cls: 'badge-low', label: 'LOW' },
  }
  const item = map[priority] || map.LOW
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold tracking-wide ${item.cls}`}>
      {priority === 'CRITICAL' && <AlertTriangle className="w-3 h-3" />}
      {item.label}
    </span>
  )
}

/** Data source badge — LIVE / CACHED / DEMO */
export function DataSourceBadge({ type }) {
  const map = {
    LIVE:   'bg-[#EE7022] text-[#FFFFFF] border-[#EE7022]',
    CACHED: 'bg-[#FFC15C] text-[#5B1A03] border-[#EE7022]',
    DEMO:   'bg-[#FFF4D2] text-[#5B1A03] border-[#FFC15C]',
  }
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold border ${map[type] || map.DEMO}`}>
      {type}
    </span>
  )
}

/** Unified status pill with explicit text label. */
export function StatusBadge({ status }) {
  const val = String(status || 'UNKNOWN')
  const isUrgent = ['ACTIVE', 'CRITICAL', 'SUBMITTED', 'REJECTED', 'DEPLETED'].includes(val)
  const isActive = ['EN_ROUTE', 'DISPATCHED', 'RESCUE_IN_PROGRESS', 'ON_MISSION', 'ARRIVED', 'MONITORING'].includes(val)
  const isDone = ['COMPLETED', 'VERIFIED', 'AVAILABLE', 'APPROVED', 'ACCEPTED', 'RESOLVED'].includes(val)

  const cls = isUrgent
    ? 'bg-[#EE7022] text-[#FFFFFF] border-[#EE7022]'
    : isActive
    ? 'bg-[#FFC15C] text-[#5B1A03] border-[#EE7022]'
    : isDone
    ? 'bg-[#FFF4D2] text-[#5B1A03] border-[#EE7022]'
    : 'bg-[#FFFFFF] text-[#5B1A03] border-[#FFC15C]'

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${cls}`}>
      {val.replace(/_/g, ' ')}
    </span>
  )
}

/** Loading spinner */
export function Spinner({ size = 'md' }) {
  const sizes = { sm: 'w-4 h-4', md: 'w-8 h-8', lg: 'w-12 h-12' }
  return (
    <div className={`relative ${sizes[size]} mx-auto`} role="status" aria-label="Loading">
      <div className="absolute inset-0 rounded-full border-2 border-[#FFF4D2]" />
      <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-[#EE7022] border-r-[#FFC15C] animate-spin" />
    </div>
  )
}

/** Generic section card */
export function Card({ title, subtitle, children, action, className = '', delay = 0 }) {
  return (
    <div
      style={{ animationDelay: `${delay}ms` }}
      className={`aegis-card animate-fade-up ${className}`}
    >
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[#FFC15C] bg-[#FFFFFF] rounded-t-2xl">
          <div>
            <h3 className="text-base font-bold text-[#5B1A03] tracking-tight">{title}</h3>
            {subtitle && <p className="text-xs font-medium text-[#EE7022] mt-0.5">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </div>
  )
}

/** Empty state */
export function EmptyState({ icon: Icon, message, sub }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 text-center px-4 animate-fade-in">
      {Icon && (
        <div className="w-14 h-14 rounded-2xl bg-[#FFF4D2] border border-[#FFC15C] flex items-center justify-center mb-3">
          <Icon className="w-7 h-7 text-[#EE7022]" />
        </div>
      )}
      <p className="text-[#5B1A03] font-bold">{message}</p>
      {sub && <p className="text-[#5B1A03] text-sm mt-1">{sub}</p>}
    </div>
  )
}

/** Inline alert & toast banner */
export function Alert({ type = 'info', message, onClose }) {
  const map = {
    info:    { cls: 'bg-[#FFF4D2] border-[#FFC15C] text-[#5B1A03]', icon: Info },
    error:   { cls: 'bg-[#EE7022] border-[#EE7022] text-[#FFFFFF]', icon: AlertTriangle },
    success: { cls: 'bg-[#FFFFFF] border-[#EE7022] text-[#5B1A03]', icon: CheckCircle2 },
    warning: { cls: 'bg-[#FFC15C] border-[#EE7022] text-[#5B1A03]', icon: AlertTriangle },
  }
  const cfg = map[type] || map.info
  const Icon = cfg.icon
  return (
    <div className={`px-4 py-3 rounded-xl border text-sm font-semibold flex items-center justify-between gap-3 animate-fade-in ${cfg.cls}`}>
      <div className="flex items-center gap-2.5">
        <Icon className="w-4 h-4 flex-shrink-0" />
        <span>{message}</span>
      </div>
      {onClose && (
        <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-[#FFF4D2] hover:text-[#5B1A03] cursor-pointer" aria-label="Dismiss">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  )
}

/** Standardized Modal Dialog */
export function Modal({ title, subtitle, onClose, children, maxWidth = 'max-w-lg' }) {
  return (
    <div className="fixed inset-0 z-50 bg-[#FFF4D2] flex items-center justify-center p-4 animate-fade-in">
      <div className={`aegis-card border border-[#FFC15C] w-full ${maxWidth} max-h-[90vh] overflow-y-auto p-6 animate-modal-in`}>
        <div className="flex items-start justify-between gap-3 pb-4 mb-4 border-b border-[#FFC15C]">
          <div>
            <h2 className="text-lg font-extrabold text-[#5B1A03]">{title}</h2>
            {subtitle && <p className="text-xs font-medium text-[#EE7022] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl border border-[#FFC15C] text-[#5B1A03] hover:bg-[#FFF4D2] cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Accessible Confirmation Dialog */
export function ConfirmDialog({ title, message, confirmLabel = 'Confirm', onConfirm, onCancel }) {
  return (
    <Modal title={title} onClose={onCancel} maxWidth="max-w-md">
      <p className="text-sm text-[#5B1A03] mb-6 leading-relaxed">{message}</p>
      <div className="flex gap-3">
        <button type="button" onClick={onCancel} className="btn-secondary flex-1 py-2.5 px-4 text-sm">
          Cancel
        </button>
        <button type="button" onClick={onConfirm} className="btn-primary flex-1 py-2.5 px-4 text-sm">
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}

/** Reusable Pagination Controls */
export function Pagination({ page, totalPages, onPageChange }) {
  if (totalPages <= 1) return null
  return (
    <div className="flex items-center justify-between px-5 py-3 border-t border-[#FFC15C] bg-[#FFFFFF] rounded-b-2xl text-xs font-bold text-[#5B1A03]">
      <span>Page {page} of {totalPages}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="btn-outline px-3 py-1.5 text-xs disabled:bg-[#FFF4D2] disabled:border-[#FFC15C] disabled:cursor-not-allowed"
        >
          Previous
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="btn-secondary px-3 py-1.5 text-xs disabled:bg-[#FFF4D2] disabled:border-[#FFC15C] disabled:cursor-not-allowed"
        >
          Next
        </button>
      </div>
    </div>
  )
}
