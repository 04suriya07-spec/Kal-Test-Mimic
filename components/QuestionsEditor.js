'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, letter, importQuestions, downloadText, SAMPLE_CSV } from '@/lib/client';

const rid = () => Math.random().toString(36).slice(2, 10);
const blankQuestion = () => ({ id: rid(), text: '', options: ['', '', '', ''], correct: 0 });

function Toggle({ checked, onChange, label, hint }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track"><span className="toggle-thumb" /></span>
      <span>
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

export default function QuestionsEditor({ test, onSaved }) {
  const router = useRouter();
  const [draft, setDraft] = useState(() => structuredClone(test));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [importOpen, setImportOpen] = useState(test.questions.length === 0);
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
  const setField = (k) => (v) => update((d) => { d[k] = v; });
  const field = (k) => (e) => { const v = e.target.value; update((d) => { d[k] = v; }); };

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
      setMsg({ type: 'ok', text: 'All changes saved.' });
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
      setImportMsg({ type: 'bad', text: 'Excel files: use File → Save As → CSV, or copy the cells and paste them in the box.' });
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
      text: `Imported ${questions.length} question${questions.length > 1 ? 's' : ''}. Review them and click Save.`,
      details: errors.length ? errors : undefined,
    });
  }

  const move = (i, dir) =>
    update((d) => {
      const j = i + dir;
      [d.questions[i], d.questions[j]] = [d.questions[j], d.questions[i]];
    });

  const addQuestion = () => {
    update((d) => { d.questions.push(blankQuestion()); });
    setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 50);
  };

  return (
    <div className="editor">
      <div className="editor-main">
        <div className="section-head">
          <h2>Questions <span className="muted">({draft.questions.length})</span></h2>
          <div className="row">
            <button className="btn secondary sm" onClick={() => setImportOpen((o) => !o)}>
              {importOpen ? 'Hide import' : '⇪ Bulk import'}
            </button>
            <button className="btn sm" onClick={addQuestion}>+ Add question</button>
          </div>
        </div>

        {importOpen && (
          <div className="panel import-panel">
            <div className="row between">
              <b>Bulk import</b>
              <button className="linkbtn" onClick={() => downloadText('sample-questions.csv', SAMPLE_CSV)}>Download sample CSV</button>
            </div>
            <p className="small muted" style={{ margin: '6px 0 10px' }}>
              One question per row: <code>question, option A, option B, [C, D, …], answer</code>. Answer = letter (A–H), number
              (1 = first) or the exact option text. Upload a <b>.csv</b> / <b>.json</b> file, or paste rows copied from Excel / Google Sheets.
            </p>
            <textarea rows={5} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={'What is 2+2?,3,4,5,6,B'} />
            <div className="row" style={{ marginTop: 10 }}>
              <label className="btn secondary sm file-btn">
                Choose file
                <input type="file" accept=".csv,.tsv,.txt,.json,.xlsx,.xls" onChange={onFile} />
              </label>
              <select value={importMode} onChange={(e) => setImportMode(e.target.value)} style={{ width: 'auto' }}>
                <option value="append">Add to existing questions</option>
                <option value="replace">Replace all questions</option>
              </select>
              <div className="grow" />
              <button className="btn sm" onClick={doImport} disabled={!importText.trim()}>Import</button>
            </div>
            {importMsg && (
              <div className={`alert ${importMsg.type}`}>
                {importMsg.text}
                {importMsg.details && <ul>{importMsg.details.slice(0, 15).map((d, i) => <li key={i}>{d}</li>)}</ul>}
              </div>
            )}
          </div>
        )}

        {draft.questions.length === 0 && !importOpen && (
          <div className="empty">
            <div className="empty-icon">❓</div>
            <h3>No questions yet</h3>
            <p className="muted">Add them one by one or bulk import from a spreadsheet.</p>
            <button className="btn" onClick={addQuestion}>+ Add question</button>
          </div>
        )}

        {draft.questions.map((q, qi) => (
          <div className="q-edit" key={q.id}>
            <div className="q-edit-head">
              <span className="q-badge">Q{qi + 1}</span>
              <div className="row" style={{ gap: 4 }}>
                <button className="icon-btn" disabled={qi === 0} onClick={() => move(qi, -1)} title="Move up">↑</button>
                <button className="icon-btn" disabled={qi === draft.questions.length - 1} onClick={() => move(qi, 1)} title="Move down">↓</button>
                <button className="icon-btn danger" onClick={() => update((d) => { d.questions.splice(qi, 1); })} title="Delete question">✕</button>
              </div>
            </div>
            <textarea
              className="q-edit-text"
              rows={2}
              value={q.text}
              placeholder="Type the question…"
              onChange={(e) => { const v = e.target.value; update((d) => { d.questions[qi].text = v; }); }}
            />
            <div className="small muted" style={{ margin: '10px 0 2px' }}>Options — click the circle to mark the correct answer</div>
            {q.options.map((o, oi) => (
              <div className={`opt-edit ${q.correct === oi ? 'correct' : ''}`} key={oi}>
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
                {q.correct === oi && <span className="correct-tag">Correct</span>}
                <button
                  className="icon-btn"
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
              <button className="linkbtn" style={{ marginTop: 10 }} onClick={() => update((d) => { d.questions[qi].options.push(''); })}>
                + Add option
              </button>
            )}
          </div>
        ))}

        {draft.questions.length > 0 && (
          <button className="add-q" onClick={addQuestion}>+ Add another question</button>
        )}
      </div>

      <aside className="editor-side">
        <div className="panel">
          <h3>Settings</h3>
          <label className="field">
            Title
            <input value={draft.title} onChange={field('title')} />
          </label>
          <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <label className="field">
              Minutes
              <input type="number" min={1} max={600} value={draft.durationMinutes} onChange={field('durationMinutes')} />
            </label>
            <label className="field">
              Warnings
              <input type="number" min={0} max={20} value={draft.maxViolations} onChange={field('maxViolations')} />
            </label>
          </div>
          <Toggle checked={!!draft.active} onChange={setField('active')} label="Open for candidates" hint="Turn off to stop new logins" />
          <Toggle
            checked={draft.requireCamera !== false}
            onChange={setField('requireCamera')}
            label="Require camera & microphone"
            hint="Records face and voice too"
          />
          <label className="field" style={{ marginTop: 12 }}>
            Instructions for candidates
            <textarea rows={3} value={draft.instructions || ''} onChange={field('instructions')} placeholder="Optional" />
          </label>
        </div>

        <div className="panel danger-zone">
          <h3>Danger zone</h3>
          <p className="small muted">Deleting a test stops candidates from opening it.</p>
          <button className="btn danger sm" onClick={removeTest}>Delete this test</button>
        </div>
      </aside>

      {(dirty || msg) && (
        <div className={`savebar ${dirty ? 'dirty' : ''}`}>
          <div className="small">
            {msg ? (
              <span className={msg.type === 'ok' ? 'right' : 'wrong'}>{msg.text}</span>
            ) : (
              <span><b>Unsaved changes</b> <span className="muted">— candidates see the last saved version</span></span>
            )}
            {msg?.details && <ul className="small wrong" style={{ margin: '4px 0 0', paddingLeft: 18 }}>{msg.details.slice(0, 6).map((d, i) => <li key={i}>{d}</li>)}</ul>}
          </div>
          <div className="row">
            {msg && !dirty && <button className="btn secondary sm" onClick={() => setMsg(null)}>Dismiss</button>}
            <button className="btn" onClick={save} disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save changes'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
