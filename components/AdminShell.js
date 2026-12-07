'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';

function AdminLogin({ onDone }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/admin/login', { password });
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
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
          <h1>Interviewer console</h1>
          <p>Create tests, share a code with candidates, and review scores, warnings and recordings in one place.</p>
        </div>
        <div className="hero-steps">
          {[
            ['Build tests', 'Add questions or import a CSV / Excel sheet.'],
            ['Share a code', 'Candidates log in with the test code.'],
            ['Proctored', 'Screen, camera and voice are recorded.'],
            ['Shortlist', 'Filter by score and export to CSV.'],
          ].map(([t, d]) => (
            <div className="hero-step" key={t}>
              <div>
                <b>{t}</b>
                <span>{d}</span>
              </div>
            </div>
          ))}
        </div>
        <p className="hero-foot">For interviewers only.</p>
      </section>
      <section className="login-main">
        <form className="login-card" onSubmit={submit}>
          <h2>Admin sign in</h2>
          <p className="muted small" style={{ marginBottom: 20 }}>Enter the admin password to continue.</p>
          <label className="field">
            Password
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus required placeholder="••••••••" />
          </label>
          {error && <div className="alert bad">{error}</div>}
          <button className="btn block lg" disabled={busy}>{busy ? 'Signing in…' : 'Sign in →'}</button>
        </form>
        <a href="/" className="admin-link">← Candidate login</a>
      </section>
    </div>
  );
}

/** Wraps admin pages: shows the login form until the admin cookie is valid. */
export default function AdminShell({ children }) {
  const [authed, setAuthed] = useState(null);
  const [storage, setStorage] = useState(null);

  const check = () =>
    api('/api/admin/me')
      .then((d) => {
        setAuthed(d.admin);
        setStorage(d.storage || null);
      })
      .catch(() => setAuthed(false));

  useEffect(() => {
    check();
  }, []);

  async function logout() {
    await api('/api/admin/logout', {}).catch(() => {});
    setAuthed(false);
  }

  if (authed === null)
    return (
      <div className="adm-loading">
        <span className="spinner" /> Loading…
      </div>
    );
  if (!authed) return <AdminLogin onDone={check} />;

  return (
    <div className="adm">
      <header className="adm-top">
        <div className="adm-top-inner">
          <a className="adm-brand" href="/admin">
            <span className="brand-logo sm">✓</span>
            <span>Assessment Portal</span>
            <span className="adm-tag">Admin</span>
          </a>
          <nav className="adm-nav">
            <a href="/admin">Tests</a>
            <a href="/" target="_blank" rel="noreferrer">Candidate page ↗</a>
            <button onClick={logout}>Log out</button>
          </nav>
        </div>
      </header>

      {(storage && !storage.recordings) || (storage && storage.onVercel && !storage.database) ? (
        <div className="adm-wrap" style={{ paddingBottom: 0 }}>
          {storage && !storage.recordings && (
            <div className="alert bad" style={{ margin: '0 0 8px' }}>
              <b>Recordings are NOT being saved.</b> No Blob store is connected (neither <code>BLOB_READ_WRITE_TOKEN</code> nor{' '}
              <code>BLOB_STORE_ID</code> is set). In Vercel open your project → <b>Storage</b> → <b>Create</b> → <b>Blob</b> (choose{' '}
              <b>Public</b> access) → connect it to this project, then <b>Redeploy</b>.
            </div>
          )}
          {storage && storage.onVercel && !storage.database && (
            <div className="alert bad" style={{ margin: 0 }}>
              <b>No database connected.</b> In Vercel → <b>Storage</b> → add <b>Upstash Redis</b>, connect it to this project, then redeploy.
            </div>
          )}
        </div>
      ) : null}

      {children}
    </div>
  );
}
