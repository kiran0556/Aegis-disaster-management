import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth.jsx'
import { AlertTriangle, Eye, EyeOff, Loader2, ArrowRight, ArrowLeft } from 'lucide-react'
import { Alert } from '../components/UI'

const DEMO_ROLES = [
  { label: 'Admin', user: 'admin', pass: 'admin123', badge: 'Full Control' },
  { label: 'Coordinator', user: 'coordinator', pass: 'coord123', badge: 'Operations' },
  { label: 'Field Team', user: 'field_team1', pass: 'field123', badge: 'Missions' },
]

export function getHomePathForRole(role) {
  if (role === 'COORDINATOR') return '/coordinator'
  if (role === 'FIELD') return '/field'
  return '/dashboard'
}

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ username: '', password: '' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [showPass, setShowPass] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const userData = await login(form.username, form.password)
      navigate(getHomePathForRole(userData?.role))
    } catch (err) {
      setError(err.response?.data?.detail || 'Login failed. Check your credentials.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#FFF4D2] flex items-center justify-center p-4">
      <div className="w-full max-w-md animate-fade-up">
        <div className="mb-4">
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#5B1A03] hover:text-[#EE7022] transition-colors">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Public Emergency Portal
          </Link>
        </div>

        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-[#EE7022] border border-[#FFC15C] mb-4">
            <AlertTriangle className="w-8 h-8 text-[#FFFFFF]" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#5B1A03]">
            Aegis <span className="text-[#EE7022]">AI</span>
          </h1>
          <p className="text-[#5B1A03] text-sm font-medium mt-1">Authorized Staff Command Login</p>
        </div>

        <div className="aegis-card p-7 sm:p-8 animate-modal-in space-y-5">
          <div>
            <h2 className="text-lg font-extrabold text-[#5B1A03]">Staff Sign In</h2>
            <p className="text-xs font-medium text-[#EE7022] mt-0.5">Role-based emergency operations access</p>
          </div>

          {error && <Alert type="error" message={error} onClose={() => setError('')} />}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#5B1A03] mb-1.5">
                Username or Field Member ID
              </label>
              <input
                type="text"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                className="aegis-input"
                placeholder="Enter username or Member ID (e.g. FT-101)"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#5B1A03] mb-1.5">
                Password / Passcode
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="aegis-input pr-10"
                  placeholder="Enter password or assigned passcode"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5B1A03] hover:text-[#EE7022] cursor-pointer"
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full py-3 flex items-center justify-center gap-2 text-sm"
            >
              {loading ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Authenticating...</>
              ) : (
                <>Sign In <ArrowRight className="w-4 h-4" /></>
              )}
            </button>
          </form>

          <div className="pt-5 border-t border-[#FFC15C]">
            <p className="text-xs font-bold uppercase tracking-wider text-[#5B1A03] mb-3 text-center">
              Quick Demo Staff Access
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {DEMO_ROLES.map(({ label, user, pass, badge }) => {
                const selected = form.username === user
                return (
                  <button
                    key={user}
                    type="button"
                    onClick={() => setForm({ username: user, password: pass })}
                    className={`text-left px-3 py-2.5 rounded-xl border transition-all cursor-pointer ${selected
                        ? 'bg-[#FFC15C] border-[#EE7022] text-[#5B1A03]'
                        : 'bg-[#FFF4D2] border-[#FFC15C] text-[#5B1A03] hover:border-[#EE7022]'
                      }`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-extrabold text-[#5B1A03]">{label}</p>
                      <span className="text-[10px] font-bold text-[#EE7022]">{badge}</span>
                    </div>
                    <p className="text-[11px] font-semibold text-[#5B1A03] mt-0.5">{user}</p>
                  </button>
                )
              })}
            </div>
            <p className="text-[11px] font-medium text-[#5B1A03] text-center mt-3">
              Field team members created by a Coordinator can sign in above using their issued Member ID and passcode.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
