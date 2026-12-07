'use client';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { upload, uploadPresigned } from '@vercel/blob/client';
import { api, letter, VIOLATION_LABELS } from '@/lib/client';

const REASON_SECONDS = 20;
const PART_MS = 2 * 60 * 1000; // recording is cut into 2-minute playable parts, each uploaded as soon as it's done

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);

async function enterFullscreen() {
  const el = document.documentElement;
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    else return false;
  } catch {
    return false;
  }
  try {
    await navigator.keyboard?.lock?.(['Escape']); // Chrome/Edge: Esc must be held to leave full-screen
  } catch {}
  return true;
}

async function exitFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.webkitFullscreenElement) document.webkitExitFullscreen();
  } catch {}
}

function pickMime(withAudio) {
  if (typeof MediaRecorder === 'undefined') return null;
  const list = withAudio
    ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
    : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  return list.find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
}

const live = (tracks) => (tracks || []).filter((t) => t.readyState === 'live');

function fmt(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
}

export default function ExamPage() {
  const { id } = useParams();

  const [phase, setPhase] = useState('loading'); // loading | setup | running | finishing | done | error
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [setupError, setSetupError] = useState('');
  const [shared, setShared] = useState(false);
  const [recording, setRecording] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState({});
  const [current, setCurrent] = useState(0);
  const [deadline, setDeadline] = useState(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [violationCount, setViolationCount] = useState(0);
  const [overlay, setOverlay] = useState(null); // { kind: 'warn' | 'final', type, count, max }
  const [secondsLeft, setSecondsLeft] = useState(REASON_SECONDS);
  const [reason, setReason] = useState('');
  const [overlayError, setOverlayError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [finishMsg, setFinishMsg] = useState('');
  const [uploadPct, setUploadPct] = useState(null);
  const [done, setDone] = useState(null);

  const phaseRef = useRef('loading');
  const infoRef = useRef(null);
  const answersRef = useRef({});
  const streamRef = useRef(null); // screen
  const camStreamRef = useRef(null); // camera + microphone
  const recsRef = useRef({}); // kind ('screen' | 'camera') -> { rec, stopped, timer }
  const camPreviewRef = useRef(null);
  const selfViewRef = useRef(null);
  const uploadQueueRef = useRef(Promise.resolve());
  const pendingUploadsRef = useRef(0);
  const uploadErrorsRef = useRef([]);
  const overlayOpenRef = useRef(false);
  const finishingRef = useRef(false);
  const countRef = useRef(0);
  const violationIndexRef = useRef(null);
  const skewRef = useRef(0);
  const saveTimerRef = useRef(null);
  const previewRef = useRef(null);
  const actions = useRef({});

  const go = (p) => {
    phaseRef.current = p;
    setPhase(p);
  };
  const streamActive = () => live(streamRef.current?.getVideoTracks()).length > 0;
  const camRequired = () => !!infoRef.current?.requireCamera;
  const camActive = () =>
    live(camStreamRef.current?.getVideoTracks()).length > 0 && live(camStreamRef.current?.getAudioTracks()).length > 0;

  // ---------- load ----------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const d = await api(`/api/attempt/${id}`);
        if (cancelled) return;
        infoRef.current = d;
        setInfo(d);
        if (d.status !== 'in_progress') {
          setDone({ status: d.status, reason: d.submitReason, already: true });
          go('done');
          return;
        }
        answersRef.current = d.answers || {};
        setAnswers(d.answers || {});
        countRef.current = d.violations;
        setViolationCount(d.violations);
        go('setup');
      } catch (e) {
        if (!cancelled) {
          setLoadError(e.message);
          go('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  // stop all capture if the page is closed
  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
    },
    []
  );

  // live previews (shared screen during setup, camera during setup and as a self-view during the test)
  useEffect(() => {
    if (phase === 'setup' && shared && previewRef.current) previewRef.current.srcObject = streamRef.current;
    if (camOn && camPreviewRef.current) camPreviewRef.current.srcObject = camStreamRef.current;
    if (camOn && selfViewRef.current) selfViewRef.current.srcObject = camStreamRef.current;
  }, [phase, shared, camOn]);

  // microphone level meter during setup, so the candidate can see the mic works
  useEffect(() => {
    if (phase !== 'setup' || !camOn) return;
    const stream = camStreamRef.current;
    if (!stream?.getAudioTracks().length) return;
    let ctx, raf;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
        setMicLevel(Math.min(100, Math.round((peak / 128) * 250)));
        raf = requestAnimationFrame(tick);
      };
      tick();
    } catch {}
    return () => {
      cancelAnimationFrame(raf);
      ctx?.close().catch(() => {});
    };
  }, [phase, camOn]);

  // ---------- screen share + recording ----------
  function reportUploadProblem(message) {
    uploadErrorsRef.current.push(message);
    api(`/api/attempt/${id}/recording-done`, { error: String(message).slice(0, 300) }).catch(() => {});
  }

  // Upload one finished part in the background (parts upload one after another).
  function queueUpload(kind, blob, type, startedAt) {
    if (!blob.size) return;
    pendingUploadsRef.current++;
    const ext = type === 'video/mp4' ? 'mp4' : 'webm';
    const testId = infoRef.current.test.id;
    const endedAt = Date.now();
    uploadQueueRef.current = uploadQueueRef.current.then(async () => {
      let lastErr;
      for (let i = 0; i < 3; i++) {
        try {
          const presigned = infoRef.current.uploadMode === 'presigned';
          const nonce = Math.random().toString(36).slice(2, 10);
          const doUpload = presigned ? uploadPresigned : upload;
          const res = await doUpload(`recordings/${testId}/${id}/${kind}-${startedAt}-${nonce}.${ext}`, blob, {
            access: 'public',
            handleUploadUrl: `/api/attempt/${id}/recording`,
            contentType: type,
            multipart: !presigned && blob.size > 20 * 1024 * 1024,
            onUploadProgress: ({ percentage }) => setUploadPct(Math.round(percentage)),
          });
          await api(`/api/attempt/${id}/recording-done`, { kind, url: res.url, size: blob.size, startedAt, endedAt });
          lastErr = null;
          break;
        } catch (e) {
          lastErr = e;
          await sleep(2000 * (i + 1));
        }
      }
      if (lastErr) reportUploadProblem(`Upload failed: ${lastErr.message}`);
      pendingUploadsRef.current--;
    });
  }

  // Build what each recorder captures from whatever is live right now:
  //   screen = shared screen + microphone voice, camera = webcam + microphone voice.
  function buildStream(kind) {
    const mic = live(camStreamRef.current?.getAudioTracks());
    const video = live((kind === 'screen' ? streamRef.current : camStreamRef.current)?.getVideoTracks());
    return video.length ? new MediaStream([...video, ...mic]) : null;
  }

  function stopRecorder(kind) {
    const cur = recsRef.current[kind];
    if (!cur) return Promise.resolve();
    clearTimeout(cur.timer);
    delete recsRef.current[kind];
    if (cur.rec.state !== 'inactive') {
      try {
        cur.rec.stop();
      } catch {}
    }
    return Promise.race([cur.stopped, sleep(4000)]);
  }

  function startRecorder(kind) {
    stopRecorder(kind); // closes (and uploads) any running part of this kind
    if (!infoRef.current?.recordingEnabled || finishingRef.current) return;
    const stream = buildStream(kind);
    if (!stream) return;
    const hasAudio = stream.getAudioTracks().length > 0;
    const mime = pickMime(hasAudio);
    if (mime === null) return reportUploadProblem('This browser cannot record (no MediaRecorder).');
    let rec;
    try {
      rec = new MediaRecorder(stream, {
        videoBitsPerSecond: kind === 'screen' ? 400_000 : 250_000,
        ...(hasAudio ? { audioBitsPerSecond: 32_000 } : {}),
        ...(mime ? { mimeType: mime } : {}),
      });
    } catch (e) {
      return reportUploadProblem(`${kind} recorder failed to start: ${e.message}`);
    }
    const type = (mime || 'video/webm').split(';')[0];
    const chunks = [];
    const startedAt = Date.now();
    rec.addEventListener('dataavailable', (e) => e.data?.size && chunks.push(e.data));
    const stopped = new Promise((res) =>
      rec.addEventListener('stop', () => { queueUpload(kind, new Blob(chunks, { type }), type, startedAt); res(); }, { once: true })
    );
    rec.start(10000);
    // Every PART_MS close this part (so it becomes a playable file and uploads) and start the next.
    const timer = setTimeout(() => {
      if (recsRef.current[kind]?.rec === rec) startRecorder(kind);
    }, PART_MS);
    recsRef.current[kind] = { rec, stopped, timer };
    if (kind === 'screen') setRecording(true);
  }

  async function enableCamera() {
    setSetupError('');
    setOverlayError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setSetupError('This browser cannot use the camera. Use desktop Chrome, Edge or Firefox.');
      return false;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15 }, facingMode: 'user' },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    } catch (e) {
      const msg =
        e?.name === 'NotFoundError'
          ? 'No camera or microphone was found. Connect a webcam and microphone and try again.'
          : e?.name === 'NotReadableError'
          ? 'Your camera or microphone is being used by another app (Zoom, Teams, …). Close it and try again.'
          : 'Camera / microphone access was blocked. Click the camera icon in the address bar, choose "Allow", then try again.';
      setSetupError(msg);
      setOverlayError(msg);
      return false;
    }
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = stream;
    stream.getTracks().forEach((t) =>
      t.addEventListener('ended', () => {
        if (camStreamRef.current !== stream) return;
        setCamOn(false);
        stopRecorder('camera');
        actions.current.violate('camera_stopped');
      })
    );
    setCamOn(true);
    startRecorder('camera');
    if (streamActive()) startRecorder('screen'); // restart so the screen recording picks up the voice too
    return true;
  }

  async function shareScreen() {
    setSetupError('');
    setOverlayError('');
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setSetupError('This browser does not support screen sharing. Use desktop Chrome, Edge or Firefox.');
      return false;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'monitor', frameRate: { ideal: 5, max: 10 } },
        audio: false,
        monitorTypeSurfaces: 'include',
        surfaceSwitching: 'exclude',
        selfBrowserSurface: 'exclude',
      });
    } catch {
      const msg = 'Screen sharing was cancelled or blocked. You must share your ENTIRE screen to take this test.';
      setSetupError(msg);
      setOverlayError(msg);
      return false;
    }
    const track = stream.getVideoTracks()[0];
    const surface = track?.getSettings?.().displaySurface;
    if (surface && surface !== 'monitor') {
      stream.getTracks().forEach((t) => t.stop());
      const msg = 'You shared a window or tab. Please choose "Entire screen" instead.';
      setSetupError(msg);
      setOverlayError(msg);
      return false;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = stream;
    track.addEventListener('ended', () => {
      if (streamRef.current !== stream) return;
      setShared(false);
      setRecording(false);
      stopRecorder('screen');
      actions.current.violate('screen_share_stopped');
    });
    startRecorder('screen');
    setShared(true);
    return true;
  }

  async function stopMedia() {
    await Promise.all([stopRecorder('screen'), stopRecorder('camera')]);
    for (const ref of [streamRef, camStreamRef]) {
      ref.current?.getTracks().forEach((t) => t.stop());
      ref.current = null;
    }
    setRecording(false);
    setCamOn(false);
  }

  // ---------- start ----------
  async function begin() {
    setSetupError('');
    if (!streamActive()) return setSetupError('Share your entire screen first (step 1).');
    if (camRequired() && !camActive()) return setSetupError('Turn on your camera and microphone first (step 2).');
    if (!consent) return setSetupError('Please accept the recording consent (step 3).');
    if (!(await enterFullscreen())) return setSetupError('Full-screen mode is required. Please allow it and try again.');
    setBusy(true);
    try {
      const r = await api(`/api/attempt/${id}/begin`, {});
      skewRef.current = r.now - Date.now();
      countRef.current = r.violations;
      setViolationCount(r.violations);
      if (r.status !== 'in_progress') {
        await finish({ auto: true, reason: r.submitReason });
        return;
      }
      setDeadline(r.deadline);
      setTimeLeft(r.deadline - r.now);
      go('running');
    } catch (e) {
      setSetupError(e.message);
      await exitFullscreen();
    } finally {
      setBusy(false);
    }
  }

  // ---------- answers ----------
  function choose(qid, idx) {
    const next = { ...answersRef.current, [qid]: idx };
    answersRef.current = next;
    setAnswers(next);
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      api(`/api/attempt/${id}/save`, { answers: answersRef.current }).catch(() => {});
    }, 800);
  }

  // ---------- violations ----------
  async function violate(type) {
    if (phaseRef.current !== 'running' || overlayOpenRef.current || finishingRef.current) return;
    overlayOpenRef.current = true;
    const max = infoRef.current.maxViolations;
    const projected = countRef.current + 1;

    if (projected > max) {
      setOverlay({ kind: 'final', type, count: projected, max });
      try {
        await api(`/api/attempt/${id}/violation`, { type, answers: answersRef.current });
      } catch {}
      await finish({ auto: true, reason: `Exceeded the maximum of ${max} warnings (last: ${VIOLATION_LABELS[type]})` });
      return;
    }

    countRef.current = projected;
    setViolationCount(projected);
    violationIndexRef.current = projected - 1;
    setReason('');
    setOverlayError('');
    setSecondsLeft(REASON_SECONDS);
    setOverlay({ kind: 'warn', type, count: projected, max, startedAt: Date.now() });

    try {
      const r = await api(`/api/attempt/${id}/violation`, { type, answers: answersRef.current });
      if (r.status !== 'in_progress') {
        await finish({ auto: true, reason: `Exceeded the maximum of ${max} warnings` });
        return;
      }
      if (Number.isInteger(r.index)) violationIndexRef.current = r.index;
      countRef.current = r.count;
      setViolationCount(r.count);
    } catch {
      /* offline: keep the local count, the reason prompt still runs */
    }
  }

  async function resumeFromWarning() {
    const text = reason.trim();
    if (text.length < 5) return setOverlayError('Please type a reason (at least 5 characters).');
    if (!streamActive()) return setOverlayError('Share your entire screen again first.');
    if (camRequired() && !camActive()) return setOverlayError('Turn your camera and microphone back on first.');
    if (!(await enterFullscreen())) return setOverlayError('Could not enter full-screen. Click the button again.');
    api(`/api/attempt/${id}/reason`, { index: violationIndexRef.current, reason: text }).catch(() => {});
    overlayOpenRef.current = false;
    setOverlay(null);
  }

  // 20-second reason countdown
  useEffect(() => {
    if (overlay?.kind !== 'warn') return;
    const t = setInterval(() => {
      const left = REASON_SECONDS - Math.floor((Date.now() - overlay.startedAt) / 1000);
      setSecondsLeft(Math.max(0, left));
      if (left <= 0) {
        clearInterval(t);
        actions.current.finish({
          auto: true,
          reason: `No reason given within ${REASON_SECONDS} seconds (${VIOLATION_LABELS[overlay.type]})`,
        });
      }
    }, 250);
    return () => clearInterval(t);
  }, [overlay]);

  // ---------- finish ----------
  async function finish({ auto, reason: why }) {
    if (finishingRef.current) return;
    finishingRef.current = true;
    clearTimeout(saveTimerRef.current);
    setConfirmOpen(false);
    go('finishing');
    setFinishMsg('Submitting your answers…');

    let result = null;
    for (let i = 0; i < 4 && !result; i++) {
      try {
        result = await api(`/api/attempt/${id}/submit`, { answers: answersRef.current, auto, reason: why });
      } catch {
        setFinishMsg('Network problem — retrying submission…');
        await sleep(1500 * (i + 1));
      }
    }
    overlayOpenRef.current = false;
    setOverlay(null);
    await stopMedia();
    await exitFullscreen();

    // Earlier parts were uploaded during the test; wait for the last one(s).
    if (pendingUploadsRef.current > 0) {
      setFinishMsg('Uploading the last part of your recording… please keep this tab open.');
      setUploadPct(0);
      await uploadQueueRef.current;
    }
    setUploadPct(null);
    setDone({
      status: result?.status || (auto ? 'auto_submitted' : 'submitted'),
      reason: result?.submitReason || why,
      submitFailed: !result,
      uploadFailed: uploadErrorsRef.current.length > 0 && !!infoRef.current?.recordingEnabled,
    });
    go('done');
  }

  actions.current = { violate, finish };

  // ---------- proctoring listeners (only while running) ----------
  useEffect(() => {
    if (phase !== 'running') return;
    const onFs = () => !isFullscreen() && actions.current.violate('fullscreen_exit');
    const onVis = () => document.visibilityState === 'hidden' && actions.current.violate('tab_switch');
    const onBlur = () => actions.current.violate('window_blur');
    const block = (e) => {
      if (e.target?.closest?.('.overlay')) return;
      e.preventDefault();
    };
    const onKey = (e) => {
      const k = e.key?.toLowerCase();
      if (
        e.key === 'F12' ||
        e.key === 'PrintScreen' ||
        ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'a', 'p', 's', 'u', 'f'].includes(k)) ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(k))
      ) {
        if (e.target?.closest?.('.overlay') && ['c', 'v', 'x', 'a'].includes(k) && !e.shiftKey) return;
        e.preventDefault();
      }
    };
    const onUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', onBlur);
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('keydown', onKey, true);
    ['contextmenu', 'copy', 'cut', 'paste', 'dragstart'].forEach((ev) => document.addEventListener(ev, block));
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('webkitfullscreenchange', onFs);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('keydown', onKey, true);
      ['contextmenu', 'copy', 'cut', 'paste', 'dragstart'].forEach((ev) => document.removeEventListener(ev, block));
    };
  }, [phase]);

  // test timer
  useEffect(() => {
    if (phase !== 'running' || !deadline) return;
    const t = setInterval(() => {
      const left = deadline - (Date.now() + skewRef.current);
      setTimeLeft(Math.max(0, left));
      if (left <= 0) {
        clearInterval(t);
        actions.current.finish({ auto: true, reason: 'Time is up' });
      }
    }, 500);
    return () => clearInterval(t);
  }, [phase, deadline]);

  // ---------- render ----------
  if (phase === 'loading') return <div className="wrap narrow"><p className="muted">Loading test…</p></div>;

  if (phase === 'error')
    return (
      <div className="wrap narrow">
        <div className="card">
          <h2>Can't open this test</h2>
          <div className="alert bad">{loadError}</div>
          <a className="btn" href="/">Back to login</a>
        </div>
      </div>
    );

  if (phase === 'finishing')
    return (
      <div className="wrap narrow">
        <div className="card center">
          <div className="big-icon">⏳</div>
          <h2>Finishing your test</h2>
          <p>{finishMsg}</p>
          {uploadPct !== null && (
            <div className="progress"><div style={{ width: `${uploadPct}%` }} /></div>
          )}
          <p className="small muted">Do not close or refresh this tab.</p>
        </div>
      </div>
    );

  if (phase === 'done')
    return (
      <div className="wrap narrow">
        <div className="card center">
          <div className="big-icon">{done?.status === 'auto_submitted' ? '⚠️' : '✅'}</div>
          <h2>
            {done?.already
              ? 'This test is already closed'
              : done?.status === 'auto_submitted'
              ? 'Your test was submitted automatically'
              : 'Your test has been submitted'}
          </h2>
          {done?.status === 'auto_submitted' && done?.reason && <div className="alert warn">Reason: {done.reason}</div>}
          {done?.submitFailed && (
            <div className="alert bad">
              We couldn't confirm the submission because of a network problem. Your answers were auto-saved during the test; please inform the interviewer.
            </div>
          )}
          {done?.uploadFailed && <div className="alert warn">The screen recording could not be uploaded completely.</div>}
          <p className="muted">Thank you{info?.name ? `, ${info.name}` : ''}. The interviewer will contact you with the next steps. You can close this window now.</p>
        </div>
      </div>
    );

  const test = info.test;

  if (phase === 'setup')
    return (
      <div className="wrap mid">
        <h1>{test.title}</h1>
        <p className="muted">
          Hi {info.name} · {test.questions.length} questions · {test.durationMinutes} minutes
        </p>

        {info.startedAt && (
          <div className="alert warn">
            You already started this test. Re-joining counts as a warning ({violationCount} of {info.maxViolations} used). The timer kept running while you were away.
          </div>
        )}

        <div className="card">
          <h3>Rules</h3>
          <ul className="rules">
            <li>
              Your <b>entire screen</b>
              {info.requireCamera && <>, <b>camera</b> and <b>microphone (voice)</b></>} are recorded for the whole test.
            </li>
            <li>
              The test runs in <b>full-screen</b>. Leaving full-screen, switching tabs/windows, stopping screen sharing
              {info.requireCamera && ' or turning off the camera/microphone'} is a <b>warning</b>.
            </li>
            <li>After each warning you have <b>{REASON_SECONDS} seconds</b> to type a reason and return, otherwise the test is submitted automatically.</li>
            <li>
              You get <b>{info.maxViolations}</b> warning{info.maxViolations === 1 ? '' : 's'}. The next one submits the test automatically.
            </li>
            <li>Copy, paste, right-click and reloading are disabled. The test submits automatically when time runs out.</li>
          </ul>
          {test.instructions && <p style={{ whiteSpace: 'pre-wrap', marginTop: 12 }}>{test.instructions}</p>}
        </div>

        <div className="card">
          <ol className="steps">
            <li>
              <span className={`num ${shared ? 'done' : ''}`}>{shared ? '✓' : 1}</span>
              <div className="grow">
                <b>Share your entire screen</b>
                <p className="small muted">In the browser dialog choose <b>Entire screen</b> (not a window or tab), then click Share.</p>
                {shared ? (
                  <video ref={previewRef} className="preview" autoPlay muted playsInline />
                ) : (
                  <button className="btn" onClick={shareScreen}>Share entire screen</button>
                )}
              </div>
            </li>
            {info.requireCamera && (
              <li>
                <span className={`num ${camOn ? 'done' : ''}`}>{camOn ? '✓' : 2}</span>
                <div className="grow">
                  <b>Turn on your camera and microphone</b>
                  <p className="small muted">Your face must be visible and your voice is recorded. Click <b>Allow</b> when the browser asks.</p>
                  {camOn ? (
                    <div className="row" style={{ alignItems: 'flex-start' }}>
                      <video ref={camPreviewRef} className="cam-preview" autoPlay muted playsInline />
                      <div className="grow">
                        <div className="small muted">Microphone — say something:</div>
                        <div className="progress"><div style={{ width: `${micLevel}%`, background: 'var(--ok)', transition: 'none' }} /></div>
                      </div>
                    </div>
                  ) : (
                    <button className="btn" onClick={enableCamera}>Turn on camera & microphone</button>
                  )}
                </div>
              </li>
            )}
            <li>
              <span className={`num ${consent ? 'done' : ''}`}>{consent ? '✓' : info.requireCamera ? 3 : 2}</span>
              <div className="grow">
                <b>Recording consent</b>
                <p className="small muted">
                  {!info.recordingEnabled ? (
                    'You are monitored live during this test.'
                  ) : recording ? (
                    <span className="rec on">Recording is on</span>
                  ) : (
                    'Recording starts automatically once you share your screen.'
                  )}
                </p>
                <label className="row small">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                  I agree that my screen{info.requireCamera ? ', camera and voice are' : ' is'} recorded and shared with the
                  interviewer for this assessment.
                </label>
              </div>
            </li>
            <li>
              <span className="num">{info.requireCamera ? 4 : 3}</span>
              <div className="grow">
                <b>Enter full-screen and start</b>
                <p className="small muted">The timer starts when you click the button.</p>
                <button className="btn lg" onClick={begin} disabled={busy || !shared || !consent || (info.requireCamera && !camOn)}>
                  {busy ? 'Starting…' : info.startedAt ? 'Re-enter full-screen & continue' : 'Enter full-screen & start test'}
                </button>
              </div>
            </li>
          </ol>
          {setupError && <div className="alert bad">{setupError}</div>}
        </div>
      </div>
    );

  // running
  const qs = test.questions;
  const q = qs[current];
  const answeredCount = qs.filter((x) => answers[x.id] !== undefined).length;

  return (
    <div className="exam">
      <header className="exam-bar">
        <div>
          <b>{test.title}</b> <span className="muted small">· {info.name}</span>
        </div>
        <div className="right-side">
          {info.recordingEnabled && (
            <span className={`rec ${recording ? 'on' : ''}`}>{recording ? 'Recording' : 'Not recording'}</span>
          )}
          <span className={`badge ${violationCount ? 'warn' : ''}`}>
            Warnings {violationCount}/{info.maxViolations}
          </span>
          <span className={`timer ${timeLeft < 60000 ? 'low' : ''}`}>{fmt(timeLeft)}</span>
          <button className="btn" onClick={() => setConfirmOpen(true)}>Submit test</button>
        </div>
      </header>

      <div className="exam-body">
        <aside className="qnav">
          <div className="grid">
            {qs.map((x, i) => (
              <button
                key={x.id}
                className={`qn ${i === current ? 'cur' : ''} ${answers[x.id] !== undefined ? 'ans' : ''}`}
                onClick={() => setCurrent(i)}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <div className="small muted">{answeredCount} of {qs.length} answered</div>
        </aside>

        <main className="qcard">
          <div className="small muted">Question {current + 1} of {qs.length}</div>
          <div className="qtext">{q.text}</div>
          <div className="opts">
            {q.options.map((o, i) => (
              <button key={i} className={`opt ${answers[q.id] === i ? 'sel' : ''}`} onClick={() => choose(q.id, i)}>
                <span className="letter">{letter(i)}</span>
                <span>{o}</span>
              </button>
            ))}
          </div>
          <div className="qfoot">
            <button className="btn secondary" disabled={current === 0} onClick={() => setCurrent((c) => c - 1)}>
              ← Previous
            </button>
            {current < qs.length - 1 ? (
              <button className="btn" onClick={() => setCurrent((c) => c + 1)}>Next →</button>
            ) : (
              <button className="btn" onClick={() => setConfirmOpen(true)}>Finish & submit</button>
            )}
          </div>
        </main>
      </div>

      {info.requireCamera && (
        <div className={`self-view ${camOn ? '' : 'off'}`}>
          {camOn ? <video ref={selfViewRef} autoPlay muted playsInline /> : <span>Camera off</span>}
        </div>
      )}

      {confirmOpen && !overlay && (
        <div className="overlay">
          <div className="modal">
            <h2>Submit the test?</h2>
            <p>
              You answered <b>{answeredCount}</b> of <b>{qs.length}</b> questions.
              {answeredCount < qs.length && ' Unanswered questions will be marked wrong.'} You can't change answers after submitting.
            </p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn secondary" onClick={() => setConfirmOpen(false)}>Go back</button>
              <button className="btn" onClick={() => finish({ auto: false })}>Submit now</button>
            </div>
          </div>
        </div>
      )}

      {overlay && (
        <div className="overlay">
          <div className="modal">
            {overlay.kind === 'final' ? (
              <div className="center">
                <div className="big-icon">⛔</div>
                <h2>Test is being submitted</h2>
                <p>
                  {VIOLATION_LABELS[overlay.type]}. You have used all {overlay.max} warnings, so your test is being submitted automatically.
                </p>
              </div>
            ) : (
              <>
                <div className="countdown">{secondsLeft}</div>
                <h2 className="center">Warning {overlay.count} of {overlay.max}</h2>
                <p className="center">
                  <b>{VIOLATION_LABELS[overlay.type]}.</b> Type the reason and go back to the test within{' '}
                  {REASON_SECONDS} seconds, or it will be submitted automatically.
                </p>
                {overlay.count >= overlay.max && (
                  <div className="alert bad">This was your last warning. The next one submits your test automatically.</div>
                )}
                {!shared && (
                  <div className="alert warn">
                    Screen sharing stopped.{' '}
                    <button className="btn sm" onClick={shareScreen}>Share entire screen again</button>
                  </div>
                )}
                {info.requireCamera && !camOn && (
                  <div className="alert warn">
                    Camera / microphone is off.{' '}
                    <button className="btn sm" onClick={enableCamera}>Turn camera & microphone back on</button>
                  </div>
                )}
                <label className="field">
                  Reason
                  <textarea
                    autoFocus
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Why did you leave the test screen?"
                    maxLength={1000}
                  />
                </label>
                {overlayError && <div className="alert bad">{overlayError}</div>}
                <button className="btn block lg" onClick={resumeFromWarning}>
                  Submit reason & return to full-screen
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
