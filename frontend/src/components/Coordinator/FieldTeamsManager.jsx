import { useState } from 'react'
import {
  Users, UserPlus, Shield, Phone, KeyRound, Edit3,
  MapPin, PlusCircle, Copy, Check, RefreshCw,
} from 'lucide-react'
import api from '../../services/api'
import { Card, Modal, StatusBadge, Alert } from '../UI'

const SPECIALIZATIONS = [
  'FLOOD_AND_LANDSLIDE',
  'URBAN_SAR_AND_COLLAPSE',
  'MEDICAL_AND_TRAUMA',
  'FIRE_AND_INDUSTRIAL',
  'GENERAL_RESCUE',
]

const MEMBER_ROLES = [
  'Responder',
  'Team Leader',
  'Paramedic',
  'Boat Operator',
  'Rescue Driver',
]

function suggestMemberId() {
  const num = Math.floor(100 + Math.random() * 899)
  return `FT-${num}`
}

export default function FieldTeamsManager({ teams = [], onUpdated, onAlert }) {
  const [formMode, setFormMode] = useState('member') // 'member' | 'team'
  const [submitting, setSubmitting] = useState(false)
  const [issuedCreds, setIssuedCreds] = useState(null)
  const [copiedId, setCopiedId] = useState(false)

  // Add Member Form
  const [memberForm, setMemberForm] = useState({
    team_id: teams[0]?.id ? String(teams[0].id) : '',
    full_name: '',
    login_id: suggestMemberId(),
    password: 'field123',
    role_in_team: 'Responder',
    phone_number: '',
  })

  // Create Team Form
  const [teamForm, setTeamForm] = useState({
    team_code: '',
    team_name: '',
    leader_name: '',
    contact_phone: '',
    specialization: 'FLOOD_AND_LANDSLIDE',
    team_strength: 6,
    vehicle_type: '',
    current_latitude: '11.2588',
    current_longitude: '75.7804',
  })

  // Reset / Edit Member Login Modal
  const [editingMember, setEditingMember] = useState(null)
  const [resetForm, setResetForm] = useState({
    new_login_id: '',
    new_password: '',
    full_name: '',
    phone_number: '',
    role_in_team: 'Responder',
    is_active: true,
  })

  // Edit Team Modal
  const [editingTeam, setEditingTeam] = useState(null)
  const [editTeamForm, setEditTeamForm] = useState({
    team_name: '',
    leader_name: '',
    contact_phone: '',
    team_strength: 6,
    specialization: 'FLOOD_AND_LANDSLIDE',
    vehicle_type: '',
    availability_status: 'AVAILABLE',
  })

  const effectiveTeamId = memberForm.team_id || (teams[0]?.id ? String(teams[0].id) : '')

  const handleAddMember = async (e) => {
    e.preventDefault()
    if (!effectiveTeamId) {
      onAlert?.({ type: 'error', text: 'Create a Field Team first before adding members.' })
      return
    }
    setSubmitting(true)
    onAlert?.(null)
    try {
      const resp = await api.post(`/api/field-teams/${effectiveTeamId}/members`, {
        login_id: memberForm.login_id.trim(),
        full_name: memberForm.full_name.trim(),
        password: memberForm.password.trim() || 'field123',
        role_in_team: memberForm.role_in_team,
        phone_number: memberForm.phone_number.trim() || null,
      })
      const chosenTeam = teams.find((t) => String(t.id) === String(effectiveTeamId))
      setIssuedCreds({
        teamName: chosenTeam?.team_name || 'Assigned Team',
        fullName: resp.data.full_name,
        loginId: resp.data.member_code,
        password: memberForm.password.trim() || 'field123',
      })
      onAlert?.({ type: 'success', text: `Member ${resp.data.full_name} added with Login ID ${resp.data.member_code}.` })
      setMemberForm({
        ...memberForm,
        full_name: '',
        login_id: suggestMemberId(),
        password: 'field123',
        phone_number: '',
      })
      await onUpdated?.()
    } catch (err) {
      onAlert?.({ type: 'error', text: err.response?.data?.detail || 'Failed to add team member' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleCreateTeam = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    onAlert?.(null)
    try {
      const resp = await api.post('/api/field-teams', {
        team_code: teamForm.team_code.trim().toUpperCase(),
        team_name: teamForm.team_name.trim(),
        leader_name: teamForm.leader_name.trim(),
        contact_phone: teamForm.contact_phone.trim() || null,
        specialization: teamForm.specialization,
        team_strength: parseInt(teamForm.team_strength, 10) || 6,
        vehicle_type: teamForm.vehicle_type.trim() || 'Rescue Unit',
        current_latitude: teamForm.current_latitude ? parseFloat(teamForm.current_latitude) : null,
        current_longitude: teamForm.current_longitude ? parseFloat(teamForm.current_longitude) : null,
      })
      onAlert?.({ type: 'success', text: `Field team '${resp.data.team_name}' (${resp.data.team_code}) created.` })
      setTeamForm({
        ...teamForm,
        team_code: '',
        team_name: '',
        leader_name: '',
        contact_phone: '',
        vehicle_type: '',
      })
      setMemberForm((prev) => ({ ...prev, team_id: String(resp.data.id) }))
      await onUpdated?.()
    } catch (err) {
      onAlert?.({ type: 'error', text: err.response?.data?.detail || 'Failed to create field team' })
    } finally {
      setSubmitting(false)
    }
  }

  const openResetModal = (teamId, member) => {
    setEditingMember({ teamId, member })
    setResetForm({
      new_login_id: member.member_code,
      new_password: '',
      full_name: member.full_name,
      phone_number: member.phone_number || '',
      role_in_team: member.role_in_team || 'Responder',
      is_active: member.is_active,
    })
  }

  const handleSaveResetMember = async (e) => {
    e.preventDefault()
    if (!editingMember) return
    setSubmitting(true)
    try {
      const resp = await api.patch(
        `/api/field-teams/${editingMember.teamId}/members/${editingMember.member.id}`,
        {
          new_login_id: resetForm.new_login_id.trim(),
          new_password: resetForm.new_password.trim() || null,
          full_name: resetForm.full_name.trim(),
          phone_number: resetForm.phone_number.trim() || null,
          role_in_team: resetForm.role_in_team,
          is_active: resetForm.is_active,
        }
      )
      onAlert?.({
        type: 'success',
        text: `Updated ${resp.data.full_name}: Login ID is now '${resp.data.member_code}'.`,
      })
      setEditingMember(null)
      await onUpdated?.()
    } catch (err) {
      onAlert?.({ type: 'error', text: err.response?.data?.detail || 'Failed to update member login' })
    } finally {
      setSubmitting(false)
    }
  }

  const openEditTeamModal = (team) => {
    setEditingTeam(team)
    setEditTeamForm({
      team_name: team.team_name,
      leader_name: team.leader_name,
      contact_phone: team.contact_phone || '',
      team_strength: team.team_strength,
      specialization: team.specialization,
      vehicle_type: team.vehicle_type || '',
      availability_status: team.availability_status,
    })
  }

  const handleSaveTeam = async (e) => {
    e.preventDefault()
    if (!editingTeam) return
    setSubmitting(true)
    try {
      await api.patch(`/api/field-teams/${editingTeam.id}`, {
        ...editTeamForm,
        team_strength: parseInt(editTeamForm.team_strength, 10) || 6,
      })
      onAlert?.({ type: 'success', text: `Team '${editTeamForm.team_name}' updated.` })
      setEditingTeam(null)
      await onUpdated?.()
    } catch (err) {
      onAlert?.({ type: 'error', text: err.response?.data?.detail || 'Failed to update team' })
    } finally {
      setSubmitting(false)
    }
  }

  const detectTeamCoords = () => {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition((pos) => {
      setTeamForm((prev) => ({
        ...prev,
        current_latitude: pos.coords.latitude.toFixed(5),
        current_longitude: pos.coords.longitude.toFixed(5),
      }))
    })
  }

  const copyIssuedCreds = () => {
    if (!issuedCreds) return
    const text = `Aegis AI Field Login | Name: ${issuedCreds.fullName} | Login ID: ${issuedCreds.loginId} | Passcode: ${issuedCreds.password}`
    navigator.clipboard?.writeText(text)
    setCopiedId(true)
    setTimeout(() => setCopiedId(false), 2000)
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Create Team / Add Member Form */}
      <div className="lg:col-span-5 space-y-4">
        <Card className="p-5 space-y-4">
          <div className="flex gap-2 border-b border-[#FFC15C] pb-3">
            <button
              type="button"
              onClick={() => setFormMode('member')}
              className={`flex-1 py-2 px-3 text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                formMode === 'member' ? 'btn-primary' : 'btn-outline'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" /> Add Team Member
            </button>
            <button
              type="button"
              onClick={() => setFormMode('team')}
              className={`flex-1 py-2 px-3 text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                formMode === 'team' ? 'btn-primary' : 'btn-outline'
              }`}
            >
              <PlusCircle className="w-3.5 h-3.5" /> New Field Team
            </button>
          </div>

          {formMode === 'member' ? (
            <form onSubmit={handleAddMember} className="space-y-3 text-xs">
              <div>
                <h3 className="text-sm font-extrabold text-[#5B1A03]">Issue Field Member Account</h3>
                <p className="text-[#EE7022] font-medium">Member logs in separately using the Login ID you provide.</p>
              </div>

              <div>
                <label className="font-bold text-[#5B1A03] block mb-1">Assign to Team *</label>
                <select
                  value={effectiveTeamId}
                  onChange={(e) => setMemberForm({ ...memberForm, team_id: e.target.value })}
                  className="aegis-select"
                  required
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.team_name} ({t.team_code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold text-[#5B1A03] block mb-1">Member Full Name *</label>
                <input
                  type="text"
                  required
                  value={memberForm.full_name}
                  onChange={(e) => setMemberForm({ ...memberForm, full_name: e.target.value })}
                  placeholder="e.g. Ravi Kumar"
                  className="aegis-input"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-[#5B1A03] block mb-1">Separate Login ID *</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={memberForm.login_id}
                      onChange={(e) => setMemberForm({ ...memberForm, login_id: e.target.value })}
                      placeholder="e.g. FT-105"
                      className="aegis-input flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => setMemberForm({ ...memberForm, login_id: suggestMemberId() })}
                      className="btn-secondary px-2.5 text-[11px]"
                      title="Generate Member Login ID"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div>
                  <label className="font-bold text-[#5B1A03] block mb-1">Passcode / Password *</label>
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={memberForm.password}
                    onChange={(e) => setMemberForm({ ...memberForm, password: e.target.value })}
                    placeholder="Min 4 chars"
                    className="aegis-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-[#5B1A03] block mb-1">Role in Squad</label>
                  <select
                    value={memberForm.role_in_team}
                    onChange={(e) => setMemberForm({ ...memberForm, role_in_team: e.target.value })}
                    className="aegis-select"
                  >
                    {MEMBER_ROLES.map((r) => <option key={r}>{r}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[#5B1A03] block mb-1">Contact Phone Number</label>
                  <input
                    type="tel"
                    value={memberForm.phone_number}
                    onChange={(e) => setMemberForm({ ...memberForm, phone_number: e.target.value })}
                    placeholder="+91-9876543210"
                    className="aegis-input"
                  />
                </div>
              </div>

              <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5 text-xs flex items-center justify-center gap-1.5">
                <UserPlus className="w-4 h-4" />
                {submitting ? 'Creating Member Login...' : 'Add Member & Create Login ID'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleCreateTeam} className="space-y-3 text-xs">
              <div>
                <h3 className="text-sm font-extrabold text-[#5B1A03]">Create New Field Team</h3>
                <p className="text-[#EE7022] font-medium">Organize a specialized unit for emergency dispatch.</p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-[#5B1A03] block mb-1">Team Code *</label>
                  <input
                    type="text"
                    required
                    value={teamForm.team_code}
                    onChange={(e) => setTeamForm({ ...teamForm, team_code: e.target.value })}
                    placeholder="FT-ECHO-05"
                    className="aegis-input"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#5B1A03] block mb-1">Team Strength *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={teamForm.team_strength}
                    onChange={(e) => setTeamForm({ ...teamForm, team_strength: e.target.value })}
                    className="aegis-input"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-[#5B1A03] block mb-1">Team Name *</label>
                <input
                  type="text"
                  required
                  value={teamForm.team_name}
                  onChange={(e) => setTeamForm({ ...teamForm, team_name: e.target.value })}
                  placeholder="Echo Coastal Water Rescue"
                  className="aegis-input"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-[#5B1A03] block mb-1">Leader Name *</label>
                  <input
                    type="text"
                    required
                    value={teamForm.leader_name}
                    onChange={(e) => setTeamForm({ ...teamForm, leader_name: e.target.value })}
                    placeholder="Insp. Meera Nair"
                    className="aegis-input"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#5B1A03] block mb-1">Team Contact Phone</label>
                  <input
                    type="tel"
                    value={teamForm.contact_phone}
                    onChange={(e) => setTeamForm({ ...teamForm, contact_phone: e.target.value })}
                    placeholder="+91-98450-11005"
                    className="aegis-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-[#5B1A03] block mb-1">Specialization *</label>
                  <select
                    value={teamForm.specialization}
                    onChange={(e) => setTeamForm({ ...teamForm, specialization: e.target.value })}
                    className="aegis-select"
                  >
                    {SPECIALIZATIONS.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[#5B1A03] block mb-1">Vehicle Type</label>
                  <input
                    type="text"
                    value={teamForm.vehicle_type}
                    onChange={(e) => setTeamForm({ ...teamForm, vehicle_type: e.target.value })}
                    placeholder="4WD Rescue Tender"
                    className="aegis-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-[#5B1A03] block mb-1">Base Latitude</label>
                  <input
                    type="number"
                    step="any"
                    value={teamForm.current_latitude}
                    onChange={(e) => setTeamForm({ ...teamForm, current_latitude: e.target.value })}
                    className="aegis-input"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#5B1A03] block mb-1">Base Longitude</label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="any"
                      value={teamForm.current_longitude}
                      onChange={(e) => setTeamForm({ ...teamForm, current_longitude: e.target.value })}
                      className="aegis-input flex-1"
                    />
                    <button
                      type="button"
                      onClick={detectTeamCoords}
                      className="btn-secondary px-2.5"
                      title="Use current GPS"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5 text-xs flex items-center justify-center gap-1.5">
                <PlusCircle className="w-4 h-4" />
                {submitting ? 'Creating Team...' : 'Create Field Team'}
              </button>
            </form>
          )}
        </Card>

        {issuedCreds && (
          <div className="aegis-card p-4 border border-[#EE7022] bg-[#FFF4D2] space-y-2 text-xs animate-modal-in">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-[#EE7022] uppercase tracking-wider">Issued Member Login Credentials</span>
              <button type="button" onClick={copyIssuedCreds} className="btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1">
                {copiedId ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedId ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="text-[#5B1A03] font-bold">{issuedCreds.fullName} · {issuedCreds.teamName}</p>
            <div className="grid grid-cols-2 gap-2 bg-[#FFFFFF] p-2.5 rounded-xl border border-[#FFC15C]">
              <div>
                <span className="text-[10px] font-bold text-[#EE7022] block">LOGIN ID</span>
                <span className="font-extrabold text-[#5B1A03]">{issuedCreds.loginId}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-[#EE7022] block">PASSCODE</span>
                <span className="font-extrabold text-[#5B1A03]">{issuedCreds.password}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Right: Teams & Members Roster */}
      <div className="lg:col-span-7 space-y-4">
        {teams.length === 0 ? (
          <Card className="p-8 text-center">
            <p className="text-sm font-bold text-[#5B1A03]">No field teams created yet.</p>
          </Card>
        ) : teams.map((team) => (
          <Card key={team.id} className="p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#FFC15C] pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FFC15C] text-[#5B1A03] text-[11px] font-extrabold">
                    {team.team_code}
                  </span>
                  <StatusBadge status={team.availability_status} />
                </div>
                <h3 className="text-base font-extrabold text-[#5B1A03] mt-1">{team.team_name}</h3>
                <p className="text-xs text-[#5B1A03] mt-0.5">
                  Lead: <strong>{team.leader_name}</strong> · {team.specialization.replace(/_/g, ' ')} · {team.team_strength} responders
                </p>
                <div className="flex flex-wrap items-center gap-3 mt-1 text-xs font-semibold text-[#EE7022]">
                  {team.contact_phone && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5" /> {team.contact_phone}
                    </span>
                  )}
                  {team.vehicle_type && <span>Vehicle: {team.vehicle_type}</span>}
                </div>
              </div>
              <button
                type="button"
                onClick={() => openEditTeamModal(team)}
                className="btn-outline px-3 py-1.5 text-xs inline-flex items-center gap-1"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit Team
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#5B1A03] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#EE7022]" /> Squad Members & Separate Login IDs ({(team.members || []).length})
              </p>

              {(team.members || []).length === 0 ? (
                <p className="text-xs text-[#5B1A03] bg-[#FFF4D2] p-3 rounded-xl border border-[#FFC15C]">
                  No individual field member logins added to this squad yet. Use the form on the left to add members.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {team.members.map((m) => (
                    <div
                      key={m.id}
                      className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-2 ${
                        m.is_active ? 'bg-[#FFF4D2] border-[#FFC15C]' : 'bg-[#FFFFFF] border-[#FFC15C]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-extrabold text-[#5B1A03] truncate">{m.full_name}</span>
                          {!m.is_active && (
                            <span className="px-1.5 py-0.5 rounded-full bg-[#FFFFFF] border border-[#FFC15C] text-[10px] font-bold">
                              Disabled
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-bold text-[#EE7022] mt-0.5">
                          Login ID: <span className="text-[#5B1A03]">{m.member_code}</span> · {m.role_in_team}
                        </p>
                        {m.phone_number && (
                          <p className="text-[11px] text-[#5B1A03] mt-0.5 inline-flex items-center gap-1">
                            <Phone className="w-3 h-3 text-[#EE7022]" /> {m.phone_number}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openResetModal(team.id, m)}
                        className="btn-secondary px-2.5 py-1.5 text-[11px] inline-flex items-center gap-1 flex-shrink-0"
                        title="Change or Reset Member Login ID"
                      >
                        <KeyRound className="w-3 h-3" /> Reset ID
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        ))}
      </div>

      {/* Modal: Reset / Change Member Login ID */}
      {editingMember && (
        <Modal
          title={`Manage Member Login — ${editingMember.member.full_name}`}
          onClose={() => setEditingMember(null)}
          maxWidth="max-w-md"
        >
          <form onSubmit={handleSaveResetMember} className="space-y-3.5 text-xs">
            <Alert
              type="info"
              message="Changing the Login ID immediately updates this member's sign-in username across the platform."
            />

            <div>
              <label className="font-bold text-[#5B1A03] block mb-1">Member Login ID *</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  minLength={3}
                  value={resetForm.new_login_id}
                  onChange={(e) => setResetForm({ ...resetForm, new_login_id: e.target.value })}
                  className="aegis-input flex-1"
                />
                <button
                  type="button"
                  onClick={() => setResetForm({ ...resetForm, new_login_id: suggestMemberId() })}
                  className="btn-secondary px-3 text-xs"
                  title="Generate New Login ID"
                >
                  Generate
                </button>
              </div>
            </div>

            <div>
              <label className="font-bold text-[#5B1A03] block mb-1">Reset Passcode (leave blank to keep existing)</label>
              <input
                type="text"
                minLength={4}
                value={resetForm.new_password}
                onChange={(e) => setResetForm({ ...resetForm, new_password: e.target.value })}
                placeholder="Optional new passcode (min 4 chars)"
                className="aegis-input"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-[#5B1A03] block mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={resetForm.full_name}
                  onChange={(e) => setResetForm({ ...resetForm, full_name: e.target.value })}
                  className="aegis-input"
                />
              </div>
              <div>
                <label className="font-bold text-[#5B1A03] block mb-1">Phone Number</label>
                <input
                  type="tel"
                  value={resetForm.phone_number}
                  onChange={(e) => setResetForm({ ...resetForm, phone_number: e.target.value })}
                  className="aegis-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-[#5B1A03] block mb-1">Role in Team</label>
                <select
                  value={resetForm.role_in_team}
                  onChange={(e) => setResetForm({ ...resetForm, role_in_team: e.target.value })}
                  className="aegis-select"
                >
                  {MEMBER_ROLES.map((r) => <option key={r}>{r}</option>)}
                </select>
              </div>
              <div>
                <label className="font-bold text-[#5B1A03] block mb-1">Account Status</label>
                <select
                  value={resetForm.is_active ? 'active' : 'disabled'}
                  onChange={(e) => setResetForm({ ...resetForm, is_active: e.target.value === 'active' })}
                  className="aegis-select"
                >
                  <option value="active">Active (Can Log In)</option>
                  <option value="disabled">Disabled</option>
                </select>
              </div>
            </div>

            <div className="flex gap-2.5 pt-2">
              <button type="button" onClick={() => setEditingMember(null)} className="btn-outline flex-1 py-2.5 text-xs">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="btn-primary flex-1 py-2.5 text-xs inline-flex items-center justify-center gap-1.5">
                <Shield className="w-3.5 h-3.5" />
                {submitting ? 'Saving...' : 'Save Login Changes'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Edit Field Team */}
      {editingTeam && (
        <Modal
          title={`Edit Team — ${editingTeam.team_code}`}
          onClose={() => setEditingTeam(null)}
          maxWidth="max-w-md"
        >
          <form onSubmit={handleSaveTeam} className="space-y-3 text-xs">
            <div>
              <label className="font-bold text-[#5B1A03] block mb-1">Team Name *</label>
              <input
                type="text"
                required
                value={editTeamForm.team_name}
                onChange={(e) => setEditTeamForm({ ...editTeamForm, team_name: e.target.value })}
                className="aegis-input"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-[#5B1A03] block mb-1">Leader Name *</label>
                <input
                  type="text"
                  required
                  value={editTeamForm.leader_name}
                  onChange={(e) => setEditTeamForm({ ...editTeamForm, leader_name: e.target.value })}
                  className="aegis-input"
                />
              </div>
              <div>
                <label className="font-bold text-[#5B1A03] block mb-1">Team Phone</label>
                <input
                  type="tel"
                  value={editTeamForm.contact_phone}
                  onChange={(e) => setEditTeamForm({ ...editTeamForm, contact_phone: e.target.value })}
                  className="aegis-input"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-[#5B1A03] block mb-1">Strength</label>
                <input
                  type="number"
                  min="1"
                  value={editTeamForm.team_strength}
                  onChange={(e) => setEditTeamForm({ ...editTeamForm, team_strength: e.target.value })}
                  className="aegis-input"
                />
              </div>
              <div>
                <label className="font-bold text-[#5B1A03] block mb-1">Availability</label>
                <select
                  value={editTeamForm.availability_status}
                  onChange={(e) => setEditTeamForm({ ...editTeamForm, availability_status: e.target.value })}
                  className="aegis-select"
                >
                  {['AVAILABLE', 'ON_MISSION', 'BUSY', 'OFF_DUTY'].map((st) => <option key={st}>{st}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="font-bold text-[#5B1A03] block mb-1">Vehicle Type</label>
              <input
                type="text"
                value={editTeamForm.vehicle_type}
                onChange={(e) => setEditTeamForm({ ...editTeamForm, vehicle_type: e.target.value })}
                className="aegis-input"
              />
            </div>
            <div className="flex gap-2.5 pt-2">
              <button type="button" onClick={() => setEditingTeam(null)} className="btn-outline flex-1 py-2.5 text-xs">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="btn-primary flex-1 py-2.5 text-xs">
                {submitting ? 'Saving...' : 'Update Team'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
