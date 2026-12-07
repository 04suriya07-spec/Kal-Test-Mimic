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
    <div className="wrap narrow">
      <h1>Admin login</h1>
      <form className="card" onSubmit={submit}>
        <label className="field">
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus required />
        </label>
        {error && <div className="alert bad">{error}</div>}
        <button className="btn block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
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

  if (authed === null) return <div className="wrap"><p className="muted">Loading…</p></div>;
  if (!authed) return <AdminLogin onDone={check} />;

  return (
    <>
      <div className="topbar">
        <div className="inner">
          <a className="brand" href="/admin">Assessment Admin</a>
          <div className="row">
            <a className="btn secondary sm" href="/" target="_blank">Candidate page ↗</a>
            <button className="btn secondary sm" onClick={logout}>Log out</button>
          </div>
        </div>
      </div>
      {storage && !storage.recordings && (
        <div className="wrap" style={{ paddingBottom: 0 }}>
          <div className="alert bad" style={{ margin: 0 }}>
            <b>Recordings are NOT being saved.</b> No Blob store is connected (neither <code>BLOB_READ_WRITE_TOKEN</code> nor{' '}
            <code>BLOB_STORE_ID</code> is set). In Vercel open your project → <b>Storage</b> → <b>Create</b> → <b>Blob</b> (choose{' '}
            <b>Public</b> access) → connect it to this project, then <b>Redeploy</b>.
          </div>
        </div>
      )}
      {storage && storage.onVercel && !storage.database && (
        <div className="wrap" style={{ paddingBottom: 0 }}>
          <div className="alert bad" style={{ margin: 0 }}>
            <b>No database connected.</b> In Vercel → <b>Storage</b> → add <b>Upstash Redis</b>, connect it to this project, then redeploy.
          </div>
        </div>
      )}
      {children}
    </>
  );
}
