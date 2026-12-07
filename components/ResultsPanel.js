'use client';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { api, letter, fmtTime, toCSV, downloadText, VIOLATION_LABELS, STATUS_LABELS } from '@/lib/client';

const STATUS_TONE = { submitted: 'ok', auto_submitted: 'bad', in_progress: 'info', not_started: '' };
const pctOf = (a) => (a.total ? Math.round((a.score / a.total) * 100) : 0);
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
const hue = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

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
    if (!confirm(`Delete ${a.name}'s attempt (and recordings)? They will be able to take the test again.`)) return;
    await api(`/api/admin/attempts/${a.id}`, undefined, 'DELETE').catch((e) => alert(e.message));
    load();
  }

  if (error) return <div className="alert bad">{error}</div>;
  if (!attempts) return <div className="adm-loading inline"><span className="spinner" /> Loading results…</div>;

  const finished = attempts.filter((a) => a.status === 'submitted' || a.status === 'auto_submitted');
  const avg = finished.length ? Math.round(finished.reduce((s, a) => s + pctOf(a), 0) / finished.length) : null;
  const best = finished.length ? Math.max(...finished.map(pctOf)) : null;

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
      <div className="stat-grid">
        <div className="stat"><span>Candidates</span><b>{attempts.length}</b></div>
        <div className="stat ok"><span>Submitted</span><b>{attempts.filter((a) => a.status === 'submitted').length}</b></div>
        <div className="stat bad"><span>Auto-submitted</span><b>{attempts.filter((a) => a.status === 'auto_submitted').length}</b></div>
        <div className="stat info"><span>In progress</span><b>{attempts.filter((a) => a.status === 'in_progress' || a.status === 'not_started').length}</b></div>
        <div className="stat"><span>Average score</span><b>{avg === null ? '—' : `${avg}%`}</b></div>
        <div className="stat"><span>Top score</span><b>{best === null ? '—' : `${best}%`}</b></div>
      </div>

      <div className="toolbar">
        <input className="search" placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto' }}>
          <option value="all">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <label className="shortlist">
          Shortlist ≥
          <input type="number" min={0} max={100} value={minPct} onChange={(e) => setMinPct(e.target.value)} placeholder="0" />%
        </label>
        <div className="grow" />
        <span className="small muted">{rows.length} of {attempts.length}</span>
        <button className="btn secondary sm" onClick={load}>↻ Refresh</button>
        <button className="btn sm" onClick={exportCSV} disabled={!rows.length}>Export CSV</button>
      </div>

      <div className="panel flush">
        {attempts.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">👥</div>
            <h3>No candidates yet</h3>
            <p className="muted">Share the test code or link. Results appear here live as candidates take the test.</p>
          </div>
        ) : rows.length === 0 ? (
          <p className="muted" style={{ padding: 20 }}>No candidates match these filters.</p>
        ) : (
          <div className="table-wrap">
            <table className="table results">
              <thead>
                <tr>
                  <th>Candidate</th>
                  <th>Status</th>
                  <th style={{ width: 200 }}>Score</th>
                  <th>Warnings</th>
                  <th>Submitted</th>
                  <th>Recording</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const pct = pctOf(a);
                  return (
                    <Fragment key={a.id}>
                      <tr className={`click ${open === a.id ? 'open' : ''}`} onClick={() => setOpen(open === a.id ? null : a.id)}>
                        <td>
                          <div className="who">
                            <span className="avatar" style={{ background: `hsl(${hue(a.email)} 55% 45%)` }}>{initials(a.name)}</span>
                            <div>
                              <b>{a.name}</b>
                              <div className="small muted">{a.email}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={`pill ${STATUS_TONE[a.status]}`}>{STATUS_LABELS[a.status]}</span>
                          {a.status === 'auto_submitted' && <div className="small muted reason-line">{a.submitReason}</div>}
                        </td>
                        <td>
                          <div className="score">
                            <b>{a.score}/{a.total}</b>
                            <div className="scorebar"><div className={pct >= 70 ? 'hi' : pct >= 40 ? 'mid' : 'lo'} style={{ width: `${pct}%` }} /></div>
                            <span className="muted small">{pct}%</span>
                          </div>
                        </td>
                        <td><span className={`pill ${a.violations.length ? 'warn' : 'ok'}`}>{a.violations.length}</span></td>
                        <td className="small">{fmtTime(a.submittedAt)}</td>
                        <td className="small">{a.recordings.length ? `🎥 ${a.recordings.length} part${a.recordings.length > 1 ? 's' : ''}` : <span className="muted">—</span>}</td>
                        <td className="small chev">{open === a.id ? '▲' : '▼'}</td>
                      </tr>
                      {open === a.id && (
                        <tr>
                          <td colSpan={7} className="detail">
                            <Details a={a} test={test} onRemove={() => remove(a)} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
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
    <div className="details">
      <div className="detail-meta">
        <div><span>Logged in</span><b>{fmtTime(a.createdAt)}</b></div>
        <div><span>Started</span><b>{fmtTime(a.startedAt)}</b></div>
        <div><span>Submitted</span><b>{fmtTime(a.submittedAt)}{a.late && ' (late)'}</b></div>
        <div><span>Result</span><b>{a.submitReason || 'Not submitted yet'}</b></div>
      </div>
      <div className="small muted" style={{ marginTop: -4 }}>Browser: {a.userAgent || '—'}</div>

      <section>
        <h3>Warnings ({a.violations.length})</h3>
        {a.violations.length === 0 ? (
          <p className="small muted">No proctoring warnings. 👍</p>
        ) : (
          <div className="timeline">
            {a.violations.map((v, i) => (
              <div className="tl-item" key={i}>
                <span className="tl-dot">{i + 1}</span>
                <div>
                  <div><b>{VIOLATION_LABELS[v.type] || v.type}</b> <span className="small muted">· {fmtTime(v.at)}</span></div>
                  <div className="small">{v.reason ? `“${v.reason}”` : <span className="wrong">No reason given</span>}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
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
                    <div key={r.url} className="rec-part">
                      <video src={r.url} controls preload="metadata" />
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
      </section>

      <section>
        <h3>Answers</h3>
        <div className="ans-grid">
          {test.questions.map((q, i) => {
            const given = a.answers[q.id];
            const right = given === q.correct;
            return (
              <div key={q.id} className={`ans-item ${given === undefined ? 'skip' : right ? 'ok' : 'no'}`}>
                <span className="ans-mark">{given === undefined ? '–' : right ? '✓' : '✗'}</span>
                <div>
                  <div className="ans-q"><b>Q{i + 1}.</b> {q.text}</div>
                  <div className="small">
                    {given === undefined ? (
                      <span className="muted">Not answered</span>
                    ) : (
                      <span className={right ? 'right' : 'wrong'}>{letter(given)}. {q.options[given]}</span>
                    )}
                    {!right && <span className="muted"> · correct: {letter(q.correct)}. {q.options[q.correct]}</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn danger sm" onClick={onRemove}>Delete attempt & allow retake</button>
      </div>
    </div>
  );
}
