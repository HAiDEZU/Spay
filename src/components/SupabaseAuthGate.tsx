import { Cloud, LoaderCircle, LockKeyhole, LogIn, UserPlus } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { ThemeToggle } from './ThemeToggle'

interface SupabaseAuthGateProps {
  children: (session: Session, signOut: () => Promise<void>) => ReactNode
}

export function SupabaseAuthGate({ children }: SupabaseAuthGateProps) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setLoading(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const submit = async () => {
    if (!supabase || !email.trim() || password.length < 6) {
      setMessage('Enter an email and a password with at least 6 characters.')
      return
    }
    setSubmitting(true)
    setMessage('')
    const result = mode === 'signin'
      ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
      : await supabase.auth.signUp({ email: email.trim(), password })
    setSubmitting(false)
    if (result.error) {
      setMessage(result.error.message)
      return
    }
    if (mode === 'signup' && !result.data.session) {
      setMessage('Account created. Check your email to confirm it, then sign in.')
      setMode('signin')
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f6f5] p-5 dark:bg-[#121416]">
        <div className="flex items-center gap-3 text-sm font-semibold text-slate-600"><LoaderCircle className="animate-spin text-emerald-700" size={20} /> Connecting to the tracker…</div>
      </div>
    )
  }

  if (session) {
    return children(session, async () => {
      if (supabase) await supabase.auth.signOut()
    })
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[#f5f6f5] p-5 dark:bg-[#121416]">
      <div className="absolute right-5 top-5"><ThemeToggle /></div>
      <main className="card w-full max-w-md overflow-hidden">
        <div className="bg-emerald-950 px-6 py-7 text-white">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10"><Cloud size={23} /></span>
          <p className="mt-5 text-sm font-semibold uppercase tracking-[0.14em] text-emerald-200">Secure admin workspace</p>
          <h1 className="mt-2 text-2xl font-semibold">SPay Tracker Cloud</h1>
          <p className="mt-2 text-sm leading-6 text-emerald-100">Sign in to manage the shared tracker. Payee links remain read-only.</p>
        </div>
        <div className="space-y-4 p-6">
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button className={`nav-button ${mode === 'signin' ? 'nav-active' : ''}`} onClick={() => { setMode('signin'); setMessage('') }}>Sign in</button>
            <button className={`nav-button ${mode === 'signup' ? 'nav-active' : ''}`} onClick={() => { setMode('signup'); setMessage('') }}>Create account</button>
          </div>
          <label>
            <span className="field-label">Email</span>
            <input className="input-field mt-1" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
          </label>
          <label>
            <span className="field-label">Password</span>
            <input className="input-field mt-1" type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && void submit()} placeholder="At least 6 characters" />
          </label>
          {message && <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-sm leading-5 text-amber-900">{message}</p>}
          <button className="button-primary w-full justify-center" disabled={submitting} onClick={() => void submit()}>
            {submitting ? <LoaderCircle className="animate-spin" size={17} /> : mode === 'signin' ? <LogIn size={17} /> : <UserPlus size={17} />}
            {submitting ? 'Please wait' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
          <p className="flex items-start gap-2 text-xs leading-5 text-slate-500"><LockKeyhole className="mt-0.5 shrink-0 text-emerald-700" size={14} /> Supabase Auth protects the admin records. Never place a service-role or secret key in this website.</p>
        </div>
      </main>
    </div>
  )
}
