'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AdminShell from '@/components/AdminShell';
import { api } from '@/lib/client';

function NewTestModal({ onClose }) {
  const router = useRouter();
  const [form, setForm] = useState({ title: '', durationMinutes: 30, maxViolations: 3 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function create(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { test } = await api('/api/admin/tests', form);
      router.push(`/admin/tests/${test.id}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={create}>
        <h2>New test</h2>
        <p className="muted small">You can add questions and change these settings on the next screen.</p>
        <label className="field">
          Title
          <input autoFocus value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Frontend Developer – Round 1" required />
        </label>
        <div className="grid2">
          <label className="field">
            Duration (minutes)
            <input type="number" min={1} max={600} value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })} />
          </label>
          <label className="field">
            Allowed warnings
            <input type="number" min={0} max={20} value={form.maxViolations} onChange={(e) => setForm({ ...form, maxViolations: e.target.value })} />
          </label>
        </div>
        {error && <div className="alert bad">{error}</div>}
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={busy}>{busy ? 'Creating…' : 'Create test →'}</button>
        </div>
      </form>
    </div>
  );
}

function Stat({ label, value, tone }) {
  return (
    <div className={`stat ${tone || ''}`}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function Dashboard() {
  const router = useRouter();
  const [tests, setTests] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState('');

  useEffect(() => {
    api('/api/admin/tests')
      .then((d) => setTests(d.tests))
      .catch((e) => setError(e.message));
  }, []);

  const list = (tests || []).filter((t) => !q || `${t.title} ${t.id}`.toLowerCase().includes(q.toLowerCase()));
  const totals = (tests || []).reduce(
    (s, t) => ({ open: s.open + (t.active ? 1 : 0), candidates: s.candidates + t.attemptCount, questions: s.questions + t.questionCount }),
    { open: 0, candidates: 0, questions: 0 }
  );

  return (
    <div className="adm-wrap">
      <div className="page-head">
        <div>
          <h1>Tests</h1>
          <p className="muted">Create a test, add questions, then share its code with candidates.</p>
        </div>
        <button className="btn lg" onClick={() => setCreating(true)}>+ New test</button>
      </div>

      {error && <div className="alert bad">{error}</div>}

      <div className="stat-grid">
        <Stat label="Tests" value={tests ? tests.length : '—'} />
        <Stat label="Open for candidates" value={tests ? totals.open : '—'} tone="ok" />
        <Stat label="Candidates" value={tests ? totals.candidates : '—'} tone="info" />
        <Stat label="Questions written" value={tests ? totals.questions : '—'} />
      </div>

      {tests && tests.length > 0 && (
        <div className="toolbar">
          <input className="search" placeholder="Search tests by title or code" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}

      {tests === null ? (
        <div className="adm-loading inline"><span className="spinner" /> Loading tests…</div>
      ) : tests.length === 0 ? (
        <div className="empty">
          <div className="empty-icon">📝</div>
          <h3>No tests yet</h3>
          <p className="muted">Create your first test, add questions, and share the code with candidates.</p>
          <button className="btn" onClick={() => setCreating(true)}>+ Create a test</button>
        </div>
      ) : (
        <div className="test-grid">
          {list.map((t) => (
            <button key={t.id} className="test-card" onClick={() => router.push(`/admin/tests/${t.id}`)}>
              <div className="test-card-top">
                <span className={`pill ${t.active ? 'ok' : ''}`}>{t.active ? 'Open' : 'Closed'}</span>
                <span className="code-chip">{t.id}</span>
              </div>
              <h3>{t.title}</h3>
              <div className="test-meta">
                <span>{t.questionCount} question{t.questionCount === 1 ? '' : 's'}</span>
                <span>{t.durationMinutes} min</span>
                <span>{t.maxViolations} warnings</span>
              </div>
              <div className="test-card-foot">
                <span><b>{t.attemptCount}</b> candidate{t.attemptCount === 1 ? '' : 's'}</span>
                <span className="go">Open →</span>
              </div>
              {t.questionCount === 0 && <div className="test-card-warn">Add questions before sharing</div>}
            </button>
          ))}
          {list.length === 0 && <p className="muted">No tests match “{q}”.</p>}
        </div>
      )}

      {creating && <NewTestModal onClose={() => setCreating(false)} />}
    </div>
  );
}

export default function AdminPage() {
  return (
    <AdminShell>
      <Dashboard />
    </AdminShell>
  );
}
