'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client';

export default function CandidateLogin() {
  const router = useRouter();
  const [form, setForm] = useState({ code: '', name: '', email: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('code');
    if (code) setForm((f) => ({ ...f, code: code.toUpperCase() }));
    setSupported(!!navigator.mediaDevices?.getDisplayMedia && !!document.documentElement.requestFullscreen);
  }, []);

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
    <div className="wrap narrow">
      <h1>Candidate login</h1>
      <p className="muted">Enter the test code you received from the interviewer.</p>
      {!supported && (
        <div className="alert bad">
          This browser can't run the test (screen sharing or full-screen is not supported). Please open this page on a
          laptop/desktop in the latest Google Chrome, Microsoft Edge or Firefox.
        </div>
      )}
      <form className="card" onSubmit={submit}>
        <label className="field">
          Test code
          <input value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} required autoComplete="off" placeholder="e.g. 7KX2QD" />
        </label>
        <label className="field">
          Full name
          <input value={form.name} onChange={set('name')} required autoComplete="name" />
        </label>
        <label className="field">
          Email
          <input type="email" value={form.email} onChange={set('email')} required autoComplete="email" />
        </label>
        {error && <div className="alert bad">{error}</div>}
        <button className="btn block lg" disabled={busy || !supported}>
          {busy ? 'Checking…' : 'Continue'}
        </button>
      </form>
      <p className="small muted">
        You'll be asked to share your entire screen (it is recorded) and to stay in full-screen mode for the whole test.
      </p>
      <p className="small center" style={{ marginTop: 32 }}>
        <a href="/admin" className="muted">Interviewer / Admin login →</a>
      </p>
    </div>
  );
}
