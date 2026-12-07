'use client';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { api, letter, fmtTime, toCSV, downloadText, VIOLATION_LABELS, STATUS_LABELS } from '@/lib/client';

const STATUS_BADGE = { submitted: 'ok', auto_submitted: 'bad', in_progress: 'info', not_started: '' };
const pctOf = (a) => (a.total ? Math.round((a.score / a.total) * 100) : 0);

export default function ResultsPanel({ test }) {
  const [attempts, setAttempts] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [minPct, setMinPct] = useState('');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');

  const load = useCallback(() => {
    api(`/api/admin/tests/${test.id}/attempts`)
      .then((d) => { setAttempts(d.attempts); setError(''); })
      .catch((e) => setError(e.message));
  }, [test.id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [load]);

  async function remove(a) {
    if (!confirm(`Delete ${a.name}'s attempt (and recording)? They will be able to take the test again.`)) return;
    await api(`/api/admin/attempts/${a.id}`, undefined, 'DELETE').catch((e) => alert(e.message));
    load();
  }

  if (error) return <div className="alert bad">{error}</div>;
  if (!attempts) return <p className="muted">Loading…</p>;

  const rows = attempts
    .filter((a) => status === 'all' || a.status === status)
    .filter((a) => !minPct || pctOf(a) >= Number(minPct))
    .filter((a) => !search || `${a.name} ${a.email}`.toLowerCase().includes(search.toLowerCase()))
    .sort((x, y) => pctOf(y) - pctOf(x) || x.violations.length - y.violations.length);

  function exportCSV() {
    downloadText(
      `${test.title.replace(/[^\w-]+/g, '_')}-results.csv`,
      toCSV([
        ['Name', 'Email', 'Status', 'Score', 'Total', 'Percent', 'Warnings', 'Started', 'Submitted', 'Submit reason', 'Warning details', 'Recordings'],
        ...rows.map((a) => [
          a.name, a.email, STATUS_LABELS[a.status], a.score, a.total, pctOf(a), a.violations.length,
          fmtTime(a.startedAt), fmtTime(a.submittedAt), a.submitReason,
          a.violations.map((v) => `${VIOLATION_LABELS[v.type]} @ ${fmtTime(v.at)}: ${v.reason || 'no reason'}`).join(' | '),
          a.recordings.map((r) => r.url).join(' '),
        ]),
      ])
    );
  }

  return (
    <div>
      <div className="card row">
        <input placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: 240 }} />
        <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto' }}>
          <option value="all">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <label className="row small" style={{ fontWeight: 600 }}>
          Shortlist: score ≥
          <input type="number" min={0} max={100} value={minPct} onChange={(e) => setMinPct(e.target.value)} style={{ width: 80 }} placeholder="0" /> %
        </label>
        <div className="grow" />
        <span className="small muted">{rows.length} of {attempts.length} candidates</span>
        <button className="btn secondary sm" onClick={load}>Refresh</button>
        <button className="btn sm" onClick={exportCSV} disabled={!rows.length}>Export CSV</button>
      </div>

      <div className="card" style={{ padding: 0 }}>
        {rows.length === 0 ? (
          <p className="muted" style={{ padding: 20 }}>No candidates match.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Candidate</th>
                  <th>Status</th>
                  <th>Score</th>
                  <th>Warnings</th>
                  <th>Submitted</th>
                  <th>Recording</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <Fragment key={a.id}>
                    <tr className="click" onClick={() => setOpen(open === a.id ? null : a.id)}>
                      <td><b>{a.name}</b><div className="small muted">{a.email}</div></td>
                      <td>
                        <span className={`badge ${STATUS_BADGE[a.status]}`}>{STATUS_LABELS[a.status]}</span>
                        {a.status === 'auto_submitted' && <div className="small muted" style={{ maxWidth: 220 }}>{a.submitReason}</div>}
                      </td>
                      <td><b>{a.score}/{a.total}</b> <span className="muted">({pctOf(a)}%)</span></td>
                      <td>
                        <span className={`badge ${a.violations.length ? 'warn' : 'ok'}`}>{a.violations.length}</span>
                      </td>
                      <td className="small">{fmtTime(a.submittedAt)}</td>
                      <td className="small">{a.recordings.length ? `${a.recordings.length} file${a.recordings.length > 1 ? 's' : ''}` : '—'}</td>
                      <td className="small" style={{ color: 'var(--brand)' }}>{open === a.id ? 'Hide ▲' : 'Details ▼'}</td>
                    </tr>
                    {open === a.id && (
                      <tr>
                        <td colSpan={7} className="detail">
                          <Details a={a} test={test} onRemove={() => remove(a)} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function Details({ a, test, onRemove }) {
  return (
    <div className="stack">
      <div className="small muted">
        Logged in {fmtTime(a.createdAt)} · Started {fmtTime(a.startedAt)} · Submitted {fmtTime(a.submittedAt)}
        {a.late && ' (late)'} · {a.submitReason || 'Not submitted yet'}
        <br />Browser: {a.userAgent || '—'}
      </div>

      <div>
        <h3>Warnings ({a.violations.length})</h3>
        {a.violations.length === 0 ? (
          <p className="small muted">No proctoring warnings.</p>
        ) : (
          <table className="table">
            <thead><tr><th>#</th><th>Time</th><th>Event</th><th>Candidate's reason</th></tr></thead>
            <tbody>
              {a.violations.map((v, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td className="small">{fmtTime(v.at)}</td>
                  <td>{VIOLATION_LABELS[v.type] || v.type}</td>
                  <td>{v.reason || <span className="muted">— no reason given</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div>
        <h3>Recordings</h3>
        {a.recordingErrors.length > 0 && (
          <div className="alert warn">
            Recording problems reported by the candidate's browser:
            <ul>{a.recordingErrors.map((e, i) => <li key={i}>{fmtTime(e.at)} — {e.message}</li>)}</ul>
          </div>
        )}
        {a.recordings.length === 0 ? (
          <p className="small muted">
            {a.status === 'in_progress' || a.status === 'not_started'
              ? 'Parts appear here every ~2 minutes while the candidate is taking the test.'
              : 'No recording was uploaded.'}
          </p>
        ) : (
          <div className="media-grid">
            {[
              ['screen', 'Screen + voice'],
              ['camera', 'Camera + voice'],
            ].map(([kind, title]) => {
              const parts = a.recordings.filter((r) => (r.kind || 'screen') === kind);
              if (!parts.length) return null;
              return (
                <div key={kind}>
                  <b>{title}</b> <span className="small muted">({parts.length} part{parts.length === 1 ? '' : 's'})</span>
                  {parts.map((r, i) => (
                    <div key={r.url} style={{ margin: '8px 0 14px' }}>
                      <video src={r.url} controls preload="metadata" style={{ width: '100%', background: '#111', borderRadius: 8 }} />
                      <div className="small">
                        Part {i + 1}
                        {r.startedAt ? ` · ${new Date(r.startedAt).toLocaleTimeString()} – ${new Date(r.endedAt).toLocaleTimeString()}` : ''} ·{' '}
                        {(r.size / 1024 / 1024).toFixed(1)} MB · <a href={r.url} target="_blank" rel="noreferrer">Open / download</a>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <h3>Answers</h3>
        <ul className="ans-list">
          {test.questions.map((q, i) => {
            const given = a.answers[q.id];
            const right = given === q.correct;
            return (
              <li key={q.id}>
                <div><b>Q{i + 1}.</b> <span style={{ whiteSpace: 'pre-wrap' }}>{q.text}</span></div>
                <div className="small">
                  {given === undefined ? (
                    <span className="wrong">Not answered</span>
                  ) : (
                    <span className={right ? 'right' : 'wrong'}>
                      {right ? '✓' : '✗'} {letter(given)}. {q.options[given]}
                    </span>
                  )}
                  {!right && <span className="muted"> · correct: {letter(q.correct)}. {q.options[q.correct]}</span>}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <button className="btn danger sm" onClick={onRemove}>Delete attempt & allow retake</button>
      </div>
    </div>
  );
}
