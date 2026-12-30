/**
 * Resource Inventory Management Page
 * Full CRUD for resources and depots with summary cards & pagination.
 */
import { useEffect, useState } from 'react'
import { Plus, Search, Trash2, Edit2, Loader2, Package } from 'lucide-react'
import { KpiCard, Spinner, Card, EmptyState, Alert, Modal, ConfirmDialog, Pagination, StatusBadge } from '../components/UI'
import api from '../services/api'
import { useAuth } from '../hooks/useAuth.jsx'

const RESOURCE_TYPES = ['FOOD', 'WATER', 'MEDICAL', 'SHELTER', 'VEHICLE', 'PERSONNEL']
const RESOURCE_ICONS = {
  FOOD: '🍱', WATER: '💧', MEDICAL: '🏥', SHELTER: '⛺', VEHICLE: '🚛', PERSONNEL: '👥',
}
const PAGE_SIZE = 10

function ResourceModal({ resource, depots, onClose, onSaved }) {
  const isEdit = !!resource?.id
  const [form, setForm] = useState({
    resource_type: resource?.resource_type || 'FOOD',
    name: resource?.name || '',
    unit: resource?.unit || 'units',
    total_quantity: resource?.total_quantity || 0,
    available_quantity: resource?.available_quantity || 0,
    allocated_quantity: resource?.allocated_quantity || 0,
    depot_id: resource?.depot_id || '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    const payload = {
      ...form,
      total_quantity: parseFloat(form.total_quantity),
      available_quantity: parseFloat(form.available_quantity),
      allocated_quantity: parseFloat(form.allocated_quantity),
      depot_id: form.depot_id || null,
    }
    try {
      if (isEdit) {
        await api.put(`/api/resources/${resource.id}`, payload)
      } else {
        await api.post('/api/resources', payload)
      }
      onSaved()
      onClose()
    } catch (err) {
      setError(err.response?.data?.detail || 'Save failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal title={`${isEdit ? 'Edit' : 'Add'} Resource`} subtitle="Update inventory stock & depot assignment" onClose={onClose} maxWidth="max-w-md">
      {error && <Alert type="error" message={error} onClose={() => setError('')} />}
      <form onSubmit={handleSubmit} className="space-y-4 mt-2">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold uppercase text-[#5B1A03] mb-1.5 block">Type</label>
            <select className="aegis-select" value={form.resource_type} onChange={e => setForm({ ...form, resource_type: e.target.value })}>
              {RESOURCE_TYPES.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-bold uppercase text-[#5B1A03] mb-1.5 block">Unit</label>
            <input className="aegis-input" value={form.unit} onChange={e => setForm({ ...form, unit: e.target.value })} placeholder="packets / liters..." />
          </div>
        </div>
        <div>
          <label className="text-xs font-bold uppercase text-[#5B1A03] mb-1.5 block">Name *</label>
          <input className="aegis-input" required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Resource description" />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="text-xs font-bold uppercase text-[#5B1A03] mb-1.5 block">Total</label>
            <input className="aegis-input" type="number" min="0" value={form.total_quantity} onChange={e => setForm({ ...form, total_quantity: e.target.value })} />
          </div>
          <div>
            <label className="text-xs font-bold uppercase text-[#5B1A03] mb-1.5 block">Available</label>
            <input className="aegis-input" type="number" min="0" value={form.available_quantity} onChange={e => setForm({ ...form, available_quantity: e.target.value })} />
          </div>
          <div>
            <label className="text-xs font-bold uppercase text-[#5B1A03] mb-1.5 block">Allocated</label>
            <input className="aegis-input" type="number" min="0" value={form.allocated_quantity} onChange={e => setForm({ ...form, allocated_quantity: e.target.value })} />
          </div>
        </div>
        <div>
          <label className="text-xs font-bold uppercase text-[#5B1A03] mb-1.5 block">Depot (optional)</label>
          <select className="aegis-select" value={form.depot_id} onChange={e => setForm({ ...form, depot_id: e.target.value })}>
            <option value="">No depot assigned</option>
            {depots.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1 py-2.5 text-sm">Cancel</button>
          <button type="submit" disabled={loading} className="btn-primary flex-1 py-2.5 text-sm flex items-center justify-center gap-2">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            {isEdit ? 'Save Changes' : 'Add Resource'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default function Resources() {
  const { user } = useAuth()
  const [resources, setResources] = useState([])
  const [depots, setDepots] = useState([])
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState('')
  const [page, setPage] = useState(1)
  const [showModal, setShowModal] = useState(false)
  const [editResource, setEditResource] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [message, setMessage] = useState(null)
  const [refreshTick, setRefreshTick] = useState(0)

  const canEdit = ['ADMIN', 'COORDINATOR'].includes(user?.role)
  const canDelete = user?.role === 'ADMIN'

  useEffect(() => {
    let active = true
    const params = new URLSearchParams()
    if (search) params.set('search', search)
    if (filterType) params.set('resource_type', filterType)

    Promise.all([
      api.get(`/api/resources?${params}`),
      api.get('/api/depots'),
      api.get('/api/resources/summary'),
    ])
      .then(([resResp, depResp, sumResp]) => {
        if (!active) return
        setResources(resResp.data)
        setDepots(depResp.data)
        setSummary(sumResp.data)
        setPage(1)
      })
      .catch((err) => console.error(err))
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [search, filterType, refreshTick])

  const triggerReload = () => {
    setLoading(true)
    setRefreshTick((t) => t + 1)
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    try {
      await api.delete(`/api/resources/${deleteTarget.id}`)
      setResources((prev) => prev.filter((r) => r.id !== deleteTarget.id))
      setDeleteTarget(null)
      setMessage({ type: 'success', text: 'Resource deleted.' })
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.detail || 'Delete failed' })
      setDeleteTarget(null)
    }
  }

  const utilPct = (r) => (r.total_quantity > 0 ? Math.round((r.allocated_quantity / r.total_quantity) * 100) : 0)
  const totalPages = Math.max(1, Math.ceil(resources.length / PAGE_SIZE))
  const pagedResources = resources.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 animate-fade-up">
        <div>
          <h1 className="text-2xl font-extrabold text-[#5B1A03] tracking-tight">
            Resource <span className="text-[#EE7022]">Inventory</span>
          </h1>
          <p className="text-[#5B1A03] text-sm font-medium mt-0.5">
            {resources.length} items across {depots.length} depots
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => { setEditResource(null); setShowModal(true) }}
            className="btn-primary flex items-center gap-2 px-4 py-2 text-xs"
          >
            <Plus className="w-4 h-4" /> Add Resource
          </button>
        )}
      </div>

      {message && <Alert type={message.type} message={message.text} onClose={() => setMessage(null)} />}

      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard title="Total Items" value={summary.total_resources} icon={Package} variant="cream" delay={0} />
          <KpiCard title="Total Available" value={Math.round(summary.total_available).toLocaleString()} icon={Package} variant="gold" subtitle="units" delay={40} />
          <KpiCard title="Total Allocated" value={Math.round(summary.total_allocated).toLocaleString()} icon={Package} variant="orange" subtitle="units" delay={80} />
          <KpiCard title="Utilization" value={`${summary.utilization_pct}%`} icon={Package} variant="brown" delay={120} />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-xs">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#EE7022]" />
          <input
            className="aegis-input pl-10"
            placeholder="Search resources..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {['', ...RESOURCE_TYPES].map((t) => (
            <button
              key={t || 'all'}
              type="button"
              onClick={() => setFilterType(t)}
              className={`px-3 py-1.5 text-xs font-bold cursor-pointer ${
                filterType === t ? 'btn-primary' : 'btn-outline'
              }`}
            >
              {t ? `${RESOURCE_ICONS[t]} ${t}` : 'All'}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Spinner size="lg" /></div>
      ) : resources.length === 0 ? (
        <Card><EmptyState icon={Package} message="No resources found" sub="Add resources or adjust filters" /></Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Resource</th>
                  <th>Type</th>
                  <th>Depot</th>
                  <th>Total</th>
                  <th>Available</th>
                  <th>Allocated</th>
                  <th>Utilization</th>
                  <th>Status</th>
                  {canEdit && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {pagedResources.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <span className="text-base">{RESOURCE_ICONS[r.resource_type]}</span>
                        <span className="font-bold text-[#5B1A03]">{r.name}</span>
                      </div>
                    </td>
                    <td>
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#FFF4D2] border border-[#FFC15C] text-[#5B1A03]">
                        {r.resource_type}
                      </span>
                    </td>
                    <td>{r.depot_name || '—'}</td>
                    <td className="font-bold">
                      {r.total_quantity.toLocaleString()} <span className="text-xs font-normal">{r.unit}</span>
                    </td>
                    <td className="font-extrabold text-[#5B1A03]">{r.available_quantity.toLocaleString()}</td>
                    <td className="font-extrabold text-[#EE7022]">{r.allocated_quantity.toLocaleString()}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <div className="w-20 h-2 bg-[#FFF4D2] border border-[#FFC15C] rounded-full overflow-hidden">
                          <div className="h-full rounded-full bg-[#EE7022]" style={{ width: `${utilPct(r)}%` }} />
                        </div>
                        <span className="text-xs font-bold">{utilPct(r)}%</span>
                      </div>
                    </td>
                    <td><StatusBadge status={r.status} /></td>
                    {canEdit && (
                      <td>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => { setEditResource(r); setShowModal(true) }}
                            className="p-1.5 rounded-lg border border-[#FFC15C] text-[#5B1A03] hover:bg-[#FFC15C] transition-colors cursor-pointer"
                            aria-label="Edit resource"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              className="p-1.5 rounded-lg border border-[#FFC15C] text-[#5B1A03] hover:bg-[#EE7022] hover:text-[#FFFFFF] transition-colors cursor-pointer"
                              aria-label="Delete resource"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </Card>
      )}

      {showModal && (
        <ResourceModal
          resource={editResource}
          depots={depots}
          onClose={() => { setShowModal(false); setEditResource(null) }}
          onSaved={triggerReload}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete Resource"
          message={`Remove "${deleteTarget.name}" from inventory?`}
          confirmLabel="Delete"
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  )
}
