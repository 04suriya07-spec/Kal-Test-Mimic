'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client';

const svg = (d) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);
const ICONS = {
  screen: svg(<><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>),
  camera: svg(<><rect x="3" y="6" width="13" height="12" rx="2" /><path d="M16 10l5-3v10l-5-3z" /></>),
  full: svg(<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />),
  timer: svg(<><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5M9 2h6" /></>),
};

const STEPS = [
  { icon: ICONS.screen, title: 'Share your entire screen', text: 'Choose “Entire screen” when the browser asks. It is recorded.' },
  { icon: ICONS.camera, title: 'Camera & microphone on', text: 'Keep your face visible. Your voice is recorded too.' },
  { icon: ICONS.full, title: 'Stay in full-screen', text: 'Leaving full-screen or switching tabs uses up a warning.' },
  { icon: ICONS.timer, title: 'Timed test', text: 'It submits automatically when the time runs out.' },
];

function Check({ ok, label }) {
  return (
    <div className={`syscheck ${ok === null ? '' : ok ? 'ok' : 'bad'}`}>
      <span className="syscheck-dot">{ok === null ? '…' : ok ? '✓' : '✕'}</span>
      {label}
    </div>
  );
}

export default function CandidateLogin() {
  const router = useRouter();
  const [form, setForm] = useState({ code: '', name: '', email: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sys, setSys] = useState({ screen: null, camera: null, fullscreen: null, desktop: null });

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('code');
    if (code) setForm((f) => ({ ...f, code: code.toUpperCase() }));
    setSys({
      screen: !!navigator.mediaDevices?.getDisplayMedia,
      camera: !!navigator.mediaDevices?.getUserMedia,
      fullscreen: !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen),
      desktop: !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent),
    });
  }, []);

  const supported = sys.screen !== false && sys.camera !== false && sys.fullscreen !== false;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { attemptId } = await api('/api/attempt/start', form);
      router.push(`/exam/${attemptId}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <section className="login-hero">
        <div className="brand-mark">
          <span className="brand-logo">✓</span>
          <span>Assessment Portal</span>
        </div>

        <div className="hero-copy">
          <h1>Your online assessment</h1>
          <p>
            A short, proctored test as part of your interview process. Read the steps below before you start. It takes
            about a minute to set up.
          </p>
        </div>

        <div className="hero-steps">
          {STEPS.map((s) => (
            <div className="hero-step" key={s.title}>
              <span className="hero-step-icon" aria-hidden="true">{s.icon}</span>
              <div>
                <b>{s.title}</b>
                <span>{s.text}</span>
              </div>
            </div>
          ))}
        </div>

        <p className="hero-foot">Your recording is only shared with the interviewer for this assessment.</p>
      </section>

      <section className="login-main">
        <form className="login-card" onSubmit={submit}>
          <h2>Start your test</h2>
          <p className="muted small" style={{ marginBottom: 20 }}>Enter the test code from your interviewer.</p>

          <label className="field">
            Test code
            <input
              className="code-input"
              value={form.code}
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase().replace(/\s/g, '') }))}
              required
              autoComplete="off"
              spellCheck={false}
              maxLength={12}
              placeholder="XXXXXX"
            />
          </label>
          <label className="field">
            Full name
            <input value={form.name} onChange={set('name')} required autoComplete="name" placeholder="As on your resume" />
          </label>
          <label className="field">
            Email
            <input type="email" value={form.email} onChange={set('email')} required autoComplete="email" placeholder="you@example.com" />
          </label>

          {error && <div className="alert bad">{error}</div>}

          <button className="btn block lg" disabled={busy || !supported}>
            {busy ? 'Checking…' : 'Continue →'}
          </button>

          <div className="syschecks">
            <div className="small muted" style={{ fontWeight: 600, marginBottom: 6 }}>Device check</div>
            <div className="syscheck-grid">
              <Check ok={sys.screen} label="Screen sharing" />
              <Check ok={sys.camera} label="Camera & mic" />
              <Check ok={sys.fullscreen} label="Full-screen" />
              <Check ok={sys.desktop} label="Laptop / desktop" />
            </div>
            {!supported && (
              <div className="alert bad" style={{ marginBottom: 0 }}>
                This browser can't run the test. Open this page on a laptop or desktop in Google Chrome, Microsoft Edge
                or Firefox.
              </div>
            )}
            {supported && sys.desktop === false && (
              <div className="alert warn" style={{ marginBottom: 0 }}>Please use a laptop or desktop computer for this test.</div>
            )}
          </div>
        </form>

        <a href="/admin" className="admin-link">Interviewer / Admin login →</a>
      </section>
    </div>
  );
}
