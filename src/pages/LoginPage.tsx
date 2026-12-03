import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Logo } from '../components/Logo';

export const LoginPage: React.FC = () => {
  const {
    login,
    requestPasswordReset,
    staff,
    supabaseConfigured,
    backendStatusMessage,
  } = useApp();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState(supabaseConfigured ? '' : 'a.mensah');
  const [password, setPassword] = useState(supabaseConfigured ? '' : 'pilot-demo');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetFeedback, setResetFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const quickAccounts = staff.filter((s) =>
    ['staff-01', 'staff-02', 'staff-04', 'staff-03'].includes(s.id)
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await login(identifier, password, rememberMe);
      if (!result.ok) {
        setError(result.error ?? 'Unable to sign in.');
        return;
      }
      navigate('/');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickFill = (username: string) => {
    setIdentifier(username);
    setPassword('pilot-demo');
    setError(null);
  };

  const handlePasswordResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetFeedback(null);
    const res = await requestPasswordReset(resetEmail || identifier);
    if (!res.ok) {
      setResetFeedback({ type: 'err', text: res.error ?? 'Unable to send reset email.' });
      return;
    }
    setResetFeedback({
      type: 'ok',
      text: 'Password recovery email dispatched. Check your official DVLA staff inbox.',
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      {/* Subtle 3-part institutional accent strip along very top */}
      <div className="h-1.5 w-full flex">
        <div className="flex-1 bg-[#CE1126]" />
        <div className="flex-1 bg-[#FCD116]" />
        <div className="flex-1 bg-[#006B3F]" />
      </div>

      <div className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-lg overflow-hidden shadow-sm">
          {/* Left Institutional Briefing Panel */}
          <div className="lg:col-span-5 bg-[#0C2340] text-white p-6 sm:p-8 flex flex-col justify-between gap-8">
            <div className="space-y-6">
              <Logo lightText />
              <div>
                <p className="text-xs font-medium text-[#FCD116] tracking-wide">
                  Dome Ultra DVLA Centre · Pilot Deployment
                </p>
                <h1 className="text-2xl font-bold mt-2 leading-tight text-white">
                  Internal Staff Coordination & Verification Desk
                </h1>
                <p className="text-sm text-slate-300 mt-3 leading-relaxed">
                  Structured verification handoff, document review, and audit-logged decisions for
                  authorized office personnel.
                </p>
              </div>
            </div>

            <div className="space-y-4 pt-6 border-t border-white/15">
              <div className="flex items-start gap-2.5 text-xs text-slate-200">
                {supabaseConfigured ? (
                  <ShieldCheck
                    className="w-4 h-4 text-[#FCD116] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : (
                  <Info className="w-4 h-4 text-[#FCD116] shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div>
                  <p className="font-semibold text-white">
                    {supabaseConfigured
                      ? 'Supabase Authentication Connected'
                      : 'Local Prototype Demo Mode'}
                  </p>
                  <p className="text-slate-300 mt-0.5 leading-relaxed">
                    {supabaseConfigured
                      ? 'Sign in with your administrator-provisioned staff email and password. Sessions and permissions are enforced via Supabase Auth and PostgreSQL Row-Level Security.'
                      : backendStatusMessage}
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-400">
                No public self-registration. Pilot access is restricted to 12 internal staff seats
                managed by Centre Administration.
              </p>
            </div>
          </div>

          {/* Right Sign-In Form */}
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center">
            <div className="mb-6">
              <h2 className="text-xl font-bold text-slate-900">Staff Sign In</h2>
              <p className="text-xs text-slate-600 mt-1">
                {supabaseConfigured
                  ? 'Enter your authorized Dome Ultra staff email and password.'
                  : 'DEMO AUTHENTICATION · Enter a pilot staff username or email below.'}
              </p>
            </div>

            {error && (
              <div
                className="mb-5 p-3 bg-red-50 border border-red-200 rounded-md flex items-start gap-2.5 text-xs text-[#CE1126]"
                role="alert"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="staff-identifier"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  {supabaseConfigured ? 'Staff Email Address' : 'Staff Email or Username'}
                </label>
                <input
                  id="staff-identifier"
                  type={supabaseConfigured ? 'email' : 'text'}
                  autoComplete={supabaseConfigured ? 'email' : 'username'}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={
                    supabaseConfigured
                      ? 'e.g. officer@dome-ultra.internal'
                      : 'e.g. a.mensah or a.mensah@dome-pilot.dvladesk.demo'
                  }
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340] focus:border-[#0C2340]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="staff-password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotOpen((prev) => !prev);
                      setResetFeedback(null);
                    }}
                    className="text-xs font-medium text-[#0C2340] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="staff-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={supabaseConfigured ? 'Enter your password' : 'Enter demo password'}
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340] focus:border-[#0C2340]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {forgotOpen && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 space-y-2">
                  <p className="font-semibold text-slate-900">
                    {supabaseConfigured ? 'Staff Password Recovery' : 'Password Recovery (Demo Notice)'}
                  </p>
                  {supabaseConfigured ? (
                    <div className="space-y-2">
                      <p>
                        Enter your staff email address to request a password reset link, or ask
                        Centre Administration to issue a reset from the Staff Management console.
                      </p>
                      <div className="flex gap-2">
                        <input
                          type="email"
                          value={resetEmail}
                          onChange={(e) => setResetEmail(e.target.value)}
                          placeholder="Staff email address"
                          className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                        />
                        <button
                          type="button"
                          onClick={(e) => void handlePasswordResetSubmit(e)}
                          className="px-3 py-1.5 text-xs font-semibold bg-[#0C2340] text-white rounded hover:bg-[#143661]"
                        >
                          Send Reset Link
                        </button>
                      </div>
                      {resetFeedback && (
                        <p
                          className={`flex items-center gap-1.5 ${
                            resetFeedback.type === 'ok' ? 'text-[#006B3F]' : 'text-[#CE1126]'
                          }`}
                        >
                          {resetFeedback.type === 'ok' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{resetFeedback.text}</span>
                        </p>
                      )}
                    </div>
                  ) : (
                    <p>
                      In the Dome Ultra pilot environment, password resets are handled by the
                      Centre Administrator. For this local demonstration mode, enter any non-empty
                      password with a valid demo staff username.
                    </p>
                  )}
                </div>
              )}

              {!supabaseConfigured && (
                <div className="flex items-center justify-between pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-[#0C2340] focus:ring-[#0C2340]"
                    />
                    <span>Remember me on this workstation</span>
                  </label>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 bg-[#0C2340] text-white text-sm font-semibold rounded-md hover:bg-[#143661] disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>
                  {submitting
                    ? 'Signing In...'
                    : supabaseConfigured
                      ? 'Sign In to DVLA Desk'
                      : 'Sign In to DVLA Desk (Demo)'}
                </span>
              </button>
            </form>

            {/* Quick Demo Account Selector ONLY rendered in Local Prototype Demo Mode */}
            {!supabaseConfigured && (
              <div className="mt-7 pt-5 border-t border-slate-200">
                <p className="text-xs font-semibold text-slate-700 mb-2.5 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-[#0C2340]" aria-hidden="true" />
                  <span>Quick-Fill Demonstration Accounts (DEMO DATA)</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {quickAccounts.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => handleQuickFill(acc.username)}
                      className={`text-left px-3 py-2 rounded-md border text-xs transition-colors ${
                        identifier.toLowerCase() === acc.username
                          ? 'border-[#0C2340] bg-slate-50'
                          : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <p className="font-semibold text-slate-900 truncate">{acc.fullName}</p>
                      <p className="text-slate-600 truncate">
                        {acc.role} · <span className="font-mono">{acc.username}</span>
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <footer className="py-4 px-6 text-center text-xs text-slate-500 border-t border-slate-200 bg-white">
        DVLA Desk · Dome Ultra DVLA Centre Pilot · Internal Staff Coordination Workspace
      </footer>
    </div>
  );
};
