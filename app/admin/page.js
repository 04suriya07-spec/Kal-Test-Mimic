'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AdminShell from '@/components/AdminShell';
import { api } from '@/lib/client';

function Dashboard() {
  const router = useRouter();
  const [tests, setTests] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ title: '', durationMinutes: 30, maxViolations: 3 });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/api/admin/tests')
      .then((d) => setTests(d.tests))
      .catch((e) => setError(e.message));
  }, []);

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
    <div className="wrap">
      <h1>Tests</h1>
      {error && <div className="alert bad">{error}</div>}

      <form className="card" onSubmit={create}>
        <h3>Create a new test</h3>
        <div className="grid2" style={{ gridTemplateColumns: '2fr 1fr 1fr auto', alignItems: 'end' }}>
          <label className="field">
            Title
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Frontend Developer – Round 1" required />
          </label>
          <label className="field">
            Duration (minutes)
            <input type="number" min={1} max={600} value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })} />
          </label>
          <label className="field">
            Allowed warnings
            <input type="number" min={0} max={20} value={form.maxViolations} onChange={(e) => setForm({ ...form, maxViolations: e.target.value })} />
          </label>
          <label className="field">
            <button className="btn" disabled={busy}>{busy ? 'Creating…' : 'Create'}</button>
          </label>
        </div>
      </form>

      <div className="card">
        {tests === null ? (
          <p className="muted">Loading…</p>
        ) : tests.length === 0 ? (
          <p className="muted">No tests yet. Create one above, then add questions.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Code</th>
                  <th>Questions</th>
                  <th>Duration</th>
                  <th>Warnings</th>
                  <th>Candidates</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {tests.map((t) => (
                  <tr key={t.id} className="click" onClick={() => router.push(`/admin/tests/${t.id}`)}>
                    <td><b>{t.title}</b></td>
                    <td><code>{t.id}</code></td>
                    <td>{t.questionCount}</td>
                    <td>{t.durationMinutes} min</td>
                    <td>{t.maxViolations}</td>
                    <td>{t.attemptCount}</td>
                    <td>{t.active ? <span className="badge ok">Open</span> : <span className="badge">Closed</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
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
