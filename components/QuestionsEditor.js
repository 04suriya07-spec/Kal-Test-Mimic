'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, letter, importQuestions, downloadText, SAMPLE_CSV } from '@/lib/client';

const rid = () => Math.random().toString(36).slice(2, 10);
const blankQuestion = () => ({ id: rid(), text: '', options: ['', '', '', ''], correct: 0 });

export default function QuestionsEditor({ test, onSaved }) {
  const router = useRouter();
  const [draft, setDraft] = useState(() => structuredClone(test));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [importText, setImportText] = useState('');
  const [importMode, setImportMode] = useState('append');
  const [importMsg, setImportMsg] = useState(null);

  const update = (fn) => {
    setDraft((d) => {
      const n = structuredClone(d);
      fn(n);
      return n;
    });
    setDirty(true);
    setMsg(null);
  };
  const field = (k, num) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : num ? e.target.value : e.target.value;
    update((d) => { d[k] = v; });
  };

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      const { test: saved } = await api(`/api/admin/tests/${test.id}`, {
        title: draft.title,
        instructions: draft.instructions,
        durationMinutes: draft.durationMinutes,
        maxViolations: draft.maxViolations,
        active: draft.active,
        requireCamera: draft.requireCamera !== false,
        questions: draft.questions,
      }, 'PUT');
      setDraft(structuredClone(saved));
      onSaved(saved);
      setDirty(false);
      setMsg({ type: 'ok', text: 'Saved.' });
    } catch (e) {
      setMsg({ type: 'bad', text: e.message, details: e.details });
    } finally {
      setSaving(false);
    }
  }

  async function removeTest() {
    if (!confirm(`Delete "${test.title}"? Candidates will no longer be able to open it.`)) return;
    await api(`/api/admin/tests/${test.id}`, undefined, 'DELETE');
    router.push('/admin');
  }

  async function onFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (/\.xlsx?$/i.test(f.name)) {
      setImportMsg({ type: 'bad', text: 'Excel files: use File → Save As → CSV, or copy the cells and paste them in the box below.' });
      return;
    }
    setImportText(await f.text());
    setImportMsg(null);
    e.target.value = '';
  }

  function doImport() {
    const { questions, errors } = importQuestions(importText);
    if (!questions.length) {
      setImportMsg({ type: 'bad', text: 'No questions could be imported.', details: errors });
      return;
    }
    update((d) => {
      d.questions = importMode === 'replace' ? questions : [...d.questions, ...questions];
    });
    setImportText('');
    setImportMsg({
      type: errors.length ? 'warn' : 'ok',
      text: `Imported ${questions.length} question${questions.length > 1 ? 's' : ''}. Review them below and click Save.`,
      details: errors.length ? errors : undefined,
    });
  }

  const move = (i, dir) =>
    update((d) => {
      const j = i + dir;
      [d.questions[i], d.questions[j]] = [d.questions[j], d.questions[i]];
    });

  return (
    <div>
      <div className="card">
        <h3>Settings</h3>
        <div className="grid2">
          <label className="field" style={{ gridColumn: '1 / -1' }}>
            Title
            <input value={draft.title} onChange={field('title')} />
          </label>
          <label className="field">
            Duration (minutes)
            <input type="number" min={1} max={600} value={draft.durationMinutes} onChange={field('durationMinutes', true)} />
          </label>
          <label className="field">
            Allowed warnings (then auto-submit)
            <input type="number" min={0} max={20} value={draft.maxViolations} onChange={field('maxViolations', true)} />
          </label>
          <label className="field row" style={{ alignSelf: 'center', fontWeight: 600 }}>
            <input type="checkbox" checked={draft.active} onChange={field('active')} /> Open for candidates
          </label>
          <label className="field row" style={{ alignSelf: 'center', fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={draft.requireCamera !== false}
              onChange={(e) => { const v = e.target.checked; update((d) => { d.requireCamera = v; }); }}
            />{' '}
            Require camera & microphone
          </label>
        </div>
        <label className="field">
          Instructions shown to candidates (optional)
          <textarea rows={3} value={draft.instructions || ''} onChange={field('instructions')} />
        </label>
      </div>

      <div className="card">
        <div className="row between">
          <h3 style={{ margin: 0 }}>Bulk import questions</h3>
          <button className="btn secondary sm" onClick={() => downloadText('sample-questions.csv', SAMPLE_CSV)}>
            Download sample CSV
          </button>
        </div>
        <p className="small muted" style={{ marginTop: 8 }}>
          One question per row: <code>question, option A, option B, [option C, …], answer</code>. The answer can be a letter
          (A–H), a number (1 = first option) or the exact option text. Upload a <b>.csv</b> / <b>.json</b> file, or copy rows
          from Excel / Google Sheets and paste them here.
        </p>
        <textarea rows={5} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={'What is 2+2?,3,4,5,6,B'} />
        <div className="row" style={{ marginTop: 10 }}>
          <input type="file" accept=".csv,.tsv,.txt,.json,.xlsx,.xls" onChange={onFile} style={{ width: 'auto' }} />
          <select value={importMode} onChange={(e) => setImportMode(e.target.value)} style={{ width: 'auto' }}>
            <option value="append">Add to existing questions</option>
            <option value="replace">Replace all questions</option>
          </select>
          <button className="btn" onClick={doImport} disabled={!importText.trim()}>Import</button>
        </div>
        {importMsg && (
          <div className={`alert ${importMsg.type}`}>
            {importMsg.text}
            {importMsg.details && <ul>{importMsg.details.slice(0, 15).map((d, i) => <li key={i}>{d}</li>)}</ul>}
          </div>
        )}
      </div>

      <h3>Questions ({draft.questions.length})</h3>
      {draft.questions.map((q, qi) => (
        <div className="card" key={q.id}>
          <div className="row between" style={{ marginBottom: 8 }}>
            <b>Question {qi + 1}</b>
            <div className="row">
              <button className="btn secondary sm" disabled={qi === 0} onClick={() => move(qi, -1)}>↑</button>
              <button className="btn secondary sm" disabled={qi === draft.questions.length - 1} onClick={() => move(qi, 1)}>↓</button>
              <button className="btn danger sm" onClick={() => update((d) => { d.questions.splice(qi, 1); })}>Delete</button>
            </div>
          </div>
          <textarea
            rows={2}
            value={q.text}
            placeholder="Question text"
            onChange={(e) => { const v = e.target.value; update((d) => { d.questions[qi].text = v; }); }}
          />
          <div className="small muted" style={{ marginTop: 8 }}>Options — select the radio button of the correct answer</div>
          {q.options.map((o, oi) => (
            <div className="opt-edit" key={oi}>
              <input
                type="radio"
                name={`correct-${q.id}`}
                checked={q.correct === oi}
                onChange={() => update((d) => { d.questions[qi].correct = oi; })}
                title="Correct answer"
              />
              <span className="letter">{letter(oi)}</span>
              <input
                value={o}
                placeholder={`Option ${letter(oi)}`}
                onChange={(e) => { const v = e.target.value; update((d) => { d.questions[qi].options[oi] = v; }); }}
              />
              <button
                className="btn secondary sm"
                disabled={q.options.length <= 2}
                title="Remove option"
                onClick={() =>
                  update((d) => {
                    const qq = d.questions[qi];
                    qq.options.splice(oi, 1);
                    if (qq.correct === oi) qq.correct = 0;
                    else if (qq.correct > oi) qq.correct--;
                  })
                }
              >
                ✕
              </button>
            </div>
          ))}
          {q.options.length < 8 && (
            <button className="btn secondary sm" style={{ marginTop: 8 }} onClick={() => update((d) => { d.questions[qi].options.push(''); })}>
              + Add option
            </button>
          )}
        </div>
      ))}
      <button className="btn secondary" onClick={() => update((d) => { d.questions.push(blankQuestion()); })}>
        + Add question
      </button>

      <div style={{ height: 24 }} />
      {msg && (
        <div className={`alert ${msg.type}`}>
          {msg.text}
          {msg.details && <ul>{msg.details.slice(0, 15).map((d, i) => <li key={i}>{d}</li>)}</ul>}
        </div>
      )}
      <div className="savebar">
        <button className="btn danger sm" onClick={removeTest}>Delete test</button>
        <div className="row">
          {dirty && <span className="small muted">Unsaved changes</span>}
          <button className="btn" onClick={save} disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </div>
  );
}
