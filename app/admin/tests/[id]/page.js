'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import AdminShell from '@/components/AdminShell';
import QuestionsEditor from '@/components/QuestionsEditor';
import ResultsPanel from '@/components/ResultsPanel';
import { api } from '@/lib/client';

function TestAdmin() {
  const { id } = useParams();
  const [test, setTest] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('questions');
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState('');

  useEffect(() => {
    setOrigin(window.location.origin);
    api(`/api/admin/tests/${id}`)
      .then((d) => {
        setTest(d.test);
        if (d.test.questions.length) setTab('results');
      })
      .catch((e) => setError(e.message));
  }, [id]);

  if (error) return <div className="wrap"><div className="alert bad">{error}</div><a href="/admin">← Back</a></div>;
  if (!test) return <div className="wrap"><p className="muted">Loading…</p></div>;

  const link = `${origin}/?code=${test.id}`;
  async function copy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="wrap">
      <a href="/admin" className="small">← All tests</a>
      <div className="row between" style={{ margin: '8px 0 16px' }}>
        <div>
          <h1 style={{ marginBottom: 4 }}>{test.title}</h1>
          <div className="row small muted">
            <span>{test.questions.length} questions · {test.durationMinutes} min · {test.maxViolations} warnings allowed</span>
            {test.active ? <span className="badge ok">Open for candidates</span> : <span className="badge">Closed</span>}
          </div>
        </div>
        <div className="card" style={{ margin: 0, padding: '10px 14px' }}>
          <div className="small muted">Test code</div>
          <div className="row">
            <span className="codebox">{test.id}</span>
            <button className="btn secondary sm" onClick={copy}>{copied ? 'Copied!' : 'Copy candidate link'}</button>
          </div>
        </div>
      </div>

      <div className="tabs">
        <button className={tab === 'questions' ? 'on' : ''} onClick={() => setTab('questions')}>Questions & settings</button>
        <button className={tab === 'results' ? 'on' : ''} onClick={() => setTab('results')}>Results</button>
      </div>

      {tab === 'questions' ? <QuestionsEditor test={test} onSaved={setTest} /> : <ResultsPanel test={test} />}
    </div>
  );
}

export default function Page() {
  return (
    <AdminShell>
      <TestAdmin />
    </AdminShell>
  );
}
