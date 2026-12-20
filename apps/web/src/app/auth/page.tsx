'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Wordmark } from '@/components/Logo';
import { Button, ErrorBox, Icon, PasswordInput } from '@/components/ui';
import { api, ApiError } from '@/lib/api';

// 'forgot' and 'reset' have no tab: they are reached from "Forgot password" and from the link in the reset email.
type Mode = 'login' | 'register' | 'otp' | 'forgot' | 'reset';
const TABS: { id: Mode; label: string }[] = [{ id: 'login', label: 'Log In' }, { id: 'register', label: 'Register' }, { id: 'otp', label: 'OTP' }];
const FIELD = 'w-full rounded-DEFAULT bg-dark-surface-container border border-dark-outline px-gutter-lg py-3 font-body text-body-md text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:ring-0';

function Field({ id, label, ...rest }: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="flex flex-col gap-gutter-xs">
      <label htmlFor={id} className="font-label text-label-sm text-dark-on-surface-variant">{label}</label>
      {rest.type === 'password' ? <PasswordInput id={id} {...rest} className={FIELD} /> : <input id={id} {...rest} className={FIELD} />}
    </div>
  );
}

function AuthForms() {
  const { user, ready, login, register, verifyOtp } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const resetToken = params.get('reset');
  const [mode, setMode] = useState<Mode>(resetToken ? 'reset' : params.get('mode') === 'register' ? 'register' : params.get('mode') === 'otp' ? 'otp' : 'login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [sent, setSent] = useState(false);
  const [password2, setPassword2] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [digits, setDigits] = useState(['', '', '', '']);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  // Only a path on this site: a crafted link must not send someone elsewhere after they sign in.
  useEffect(() => {
    if (!ready || !user || resetToken) return; // someone with a reset link still gets to choose a password
    const next = params.get('next') ?? '/';
    router.replace(/^\/(?![\/\\])/.test(next) ? next : '/');
  }, [ready, user, router, params, resetToken]);

  const go = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); } catch (e) { setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.'); } finally { setBusy(false); }
  };
  const switchMode = (m: Mode) => { setMode(m); setError(null); setNotice(null); };

  const submitLogin = (e: FormEvent) => { e.preventDefault(); void go(() => login(email, password)); };
  const submitRegister = (e: FormEvent) => { e.preventDefault(); void go(() => register(name, email, password)); };
  const sendCode = (e?: FormEvent) => {
    e?.preventDefault();
    void go(async () => {
      const r = await api<{ message: string; devCode?: string }>('/auth/otp/request', { body: { email }, auth: false });
      setSent(true);
      setNotice(r.devCode ? `Development mode: your code is ${r.devCode}.` : r.message ?? 'If that email has an account, a code is on its way.');
      setTimeout(() => boxes.current[0]?.focus(), 50);
    });
  };
  const submitForgot = (e: FormEvent) => {
    e.preventDefault();
    void go(async () => {
      await api('/auth/password/forgot', { body: { email }, auth: false });
      setResetSent(true);
    });
  };
  const submitReset = (e: FormEvent) => {
    e.preventDefault();
    if (password !== password2) { setError('The two passwords do not match.'); return; }
    void go(async () => {
      await api('/auth/password/reset', { body: { token: resetToken, password }, auth: false });
      setPassword(''); setPassword2('');
      router.replace('/auth'); // drops the used link from the address bar
      setMode('login');
      setNotice('Your password was changed. Log in with the new one.');
    });
  };
  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    const code = digits.join('');
    if (code.length !== 4) { setError('Enter the 4-digit code.'); return; }
    void go(() => verifyOtp(email, code));
  };
  const setDigit = (i: number, v: string) => {
    const d = v.replace(/\D/g, '');
    if (d.length > 1) { // paste
      const next = d.slice(0, 4).split('');
      setDigits([0, 1, 2, 3].map((n) => next[n] ?? ''));
      boxes.current[Math.min(next.length, 3)]?.focus();
      return;
    }
    setDigits((cur) => cur.map((x, n) => (n === i ? d : x)));
    if (d && i < 3) boxes.current[i + 1]?.focus();
  };

  return (
    <div className="min-h-screen max-w-md mx-auto bg-dark-surface flex flex-col justify-between px-page-margin py-gutter-xl">
      <div className="flex flex-col gap-gutter-xl">
        <header className="flex items-center justify-between">
          <Link href="/" aria-label="Back to predictions" className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-dark-surface-container text-dark-on-surface border border-dark-outline hover:bg-dark-surface-container-high">
            <Icon name="chevron_left" className="text-title-md" />
          </Link>
          <Wordmark className="text-headline-lg-mobile" />
          <span className="w-10 h-10" aria-hidden="true" />
        </header>

        <div className="grid grid-cols-3 rounded-full bg-dark-surface-container border border-dark-outline p-1" role="tablist" aria-label="Account access mode">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={mode === t.id} onClick={() => switchMode(t.id)}
              className={`rounded-full py-2 font-label text-label-md transition-colors duration-state-change ${mode === t.id ? 'bg-dark-primary text-dark-on-primary' : 'text-dark-on-surface-variant hover:text-dark-on-surface'}`}>
              {t.label}
            </button>
          ))}
        </div>

        {error && <ErrorBox message={error} />}
        {notice && <div role="status" className="rounded-DEFAULT bg-dark-success-container border border-dark-success text-dark-on-success-container px-gutter-lg py-gutter-md font-label text-label-md">{notice}</div>}

        {mode === 'login' && (
          <form onSubmit={submitLogin} className="flex flex-col gap-gutter-lg">
            <h1 className="font-headline text-headline-lg-mobile text-dark-on-surface">Log In</h1>
            <Field id="login-email" label="User Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            <div className="flex flex-col gap-gutter-xs">
              <Field id="login-password" label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" />
              <div className="flex justify-end pt-1">
                <button type="button" onClick={() => { switchMode('forgot'); setResetSent(false); }} className="font-label text-label-sm text-dark-primary hover:underline">Forgot Password</button>
              </div>
            </div>
            <Button type="submit" size="lg" disabled={busy}>{busy ? 'Logging in…' : 'Log In'}</Button>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={submitRegister} className="flex flex-col gap-gutter-md">
            <h1 className="font-headline text-headline-lg-mobile text-dark-on-surface">Register</h1>
            <Field id="reg-name" label="User Name" type="text" autoComplete="name" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Wade Warren" />
            <Field id="reg-email" label="User Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            <Field id="reg-pass" label="Password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
            <Button type="submit" size="lg" disabled={busy}>{busy ? 'Creating account…' : 'Create Account'}</Button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={submitForgot} className="flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs">
              <h1 className="font-headline text-headline-lg-mobile text-dark-on-surface">Reset your password</h1>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                {resetSent
                  ? 'If that email has an account, a reset link is on its way. It works once and expires in 1 hour. Check your spam folder too.'
                  : 'Enter your email and we will send you a link to choose a new password.'}
              </p>
            </div>
            <Field id="forgot-email" label="User Email" type="email" autoComplete="email" required value={email} disabled={resetSent} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            {!resetSent && <Button type="submit" size="lg" disabled={busy}>{busy ? 'Sending…' : 'Send Reset Link'}</Button>}
            <div className="flex justify-between">
              <button type="button" onClick={() => switchMode('login')} className="font-label text-label-sm text-dark-primary hover:underline">Back to log in</button>
              <button type="button" onClick={() => switchMode('otp')} className="font-label text-label-sm text-dark-primary hover:underline">Sign in with a code instead</button>
            </div>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={submitReset} className="flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs">
              <h1 className="font-headline text-headline-lg-mobile text-dark-on-surface">Choose a new password</h1>
              <p className="font-body text-body-sm text-dark-on-surface-variant">At least 8 characters. You will be signed out on your other devices.</p>
            </div>
            <Field id="reset-pass" label="New Password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
            <Field id="reset-pass2" label="Repeat New Password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={password2} onChange={(e) => setPassword2(e.target.value)} placeholder="Type it again" />
            <Button type="submit" size="lg" disabled={busy}>{busy ? 'Saving…' : 'Change Password'}</Button>
            <button type="button" onClick={() => { router.replace('/auth'); switchMode('forgot'); setResetSent(false); }} className="font-label text-label-sm text-dark-primary hover:underline self-center">Link expired? Get a new one</button>
          </form>
        )}

        {mode === 'otp' && (
          <form onSubmit={sent ? submitCode : sendCode} className="flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs">
              <h1 className="font-headline text-headline-lg-mobile text-dark-on-surface">OTP Verification</h1>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                {sent ? 'A 4-digit code has been sent to your email.' : 'Enter your email and we will send you a 4-digit code to sign in without a password.'}
              </p>
            </div>
            <Field id="otp-email" label="User Email" type="email" autoComplete="email" required value={email} disabled={sent} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            {sent && (
              <div className="grid grid-cols-4 gap-gutter-md">
                {digits.map((d, i) => (
                  <input key={i} ref={(el) => { boxes.current[i] = el; }} value={d} onChange={(e) => setDigit(i, e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Backspace' && !d && i > 0) boxes.current[i - 1]?.focus(); }}
                    inputMode="numeric" autoComplete="one-time-code" aria-label={`Digit ${i + 1}`} maxLength={4}
                    className="text-center rounded-DEFAULT bg-dark-surface-container border border-dark-outline py-3 font-display text-headline-lg-mobile text-dark-on-surface tabular-nums focus:border-dark-primary focus:ring-0" />
                ))}
              </div>
            )}
            <Button type="submit" size="lg" disabled={busy}>{busy ? 'Please wait…' : sent ? 'Verify Code' : 'Send Code'}</Button>
            {sent && <button type="button" onClick={() => { setSent(false); setDigits(['', '', '', '']); setNotice(null); }} className="font-label text-label-sm text-dark-primary hover:underline self-center">Use a different email or resend</button>}
          </form>
        )}
      </div>

      <div className="flex flex-col items-center gap-gutter-md pt-gutter-xl">
        <span className="font-label text-label-sm text-dark-on-surface-variant">Or continue with</span>
        <div className="flex items-center gap-gutter-md">
          <button type="button" disabled title="Coming soon" aria-label="Continue with Google (coming soon)" className="w-11 h-11 rounded-full bg-dark-surface-container border border-dark-outline flex items-center justify-center font-headline text-title-md text-dark-on-surface opacity-50 cursor-not-allowed">G</button>
          <button type="button" disabled title="Coming soon" aria-label="Continue with Apple (coming soon)" className="w-11 h-11 rounded-full bg-dark-surface-container border border-dark-outline flex items-center justify-center text-dark-on-surface opacity-50 cursor-not-allowed">
            <Icon name="phone_iphone" className="text-title-md" />
          </button>
        </div>
        <span className="font-label text-label-sm text-dark-on-surface-variant">Social sign-in is coming soon.</span>
      </div>
    </div>
  );
}

export default function AuthPage() {
  return <Suspense><AuthForms /></Suspense>;
}
