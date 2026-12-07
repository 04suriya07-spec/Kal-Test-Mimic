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
  const [copied, setCopied] = useState('');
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

  if (error)
    return (
      <div className="adm-wrap">
        <a href="/admin" className="back-link">← All tests</a>
        <div className="alert bad">{error}</div>
      </div>
    );
  if (!test) return <div className="adm-loading inline"><span className="spinner" /> Loading…</div>;

  const link = `${origin}/?code=${test.id}`;
  async function copy(text, what) {
    await navigator.clipboard.writeText(text);
    setCopied(what);
    setTimeout(() => setCopied(''), 1500);
  }

  return (
    <div className="adm-wrap">
      <a href="/admin" className="back-link">← All tests</a>

      <div className="test-hero">
        <div className="test-hero-main">
          <div className="row" style={{ gap: 8, marginBottom: 6 }}>
            <span className={`pill ${test.active ? 'ok' : ''}`}>{test.active ? 'Open for candidates' : 'Closed'}</span>
            {test.requireCamera !== false && <span className="pill info">Camera + mic</span>}
          </div>
          <h1>{test.title}</h1>
          <div className="test-meta lg">
            <span>{test.questions.length} questions</span>
            <span>{test.durationMinutes} minutes</span>
            <span>{test.maxViolations} warnings allowed</span>
          </div>
        </div>
        <div className="share-box">
          <div className="share-label">Test code</div>
          <div className="share-code">{test.id}</div>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn sm" onClick={() => copy(link, 'link')}>{copied === 'link' ? '✓ Copied' : 'Copy candidate link'}</button>
            <button className="btn secondary sm" onClick={() => copy(test.id, 'code')}>{copied === 'code' ? '✓ Copied' : 'Copy code'}</button>
          </div>
        </div>
      </div>

      <div className="seg">
        <button className={tab === 'questions' ? 'on' : ''} onClick={() => setTab('questions')}>
          Questions & settings <span className="seg-count">{test.questions.length}</span>
        </button>
        <button className={tab === 'results' ? 'on' : ''} onClick={() => setTab('results')}>
          Results
        </button>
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
