import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useAuth } from '../../context/AuthContext';
import { listRecordings, uploadRecording, deleteRecording, recordingUrl } from '../../services/recordings';
import type { Recording } from '../../services/recordings';
import './SongRecordings.css';

interface SongRecordingsProps {
  songId: string;
}

const MAX_BYTES = 20 * 1024 * 1024;

function pickRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = ['audio/webm', 'audio/mp4', 'audio/ogg'];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported?.(mime)) return mime;
  }
  return 'audio/webm';
}

export default function SongRecordings({ songId }: SongRecordingsProps) {
  const { isAuthenticated } = useAuth();
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const canRecord = typeof navigator !== 'undefined'
    && Boolean(navigator.mediaDevices?.getUserMedia)
    && typeof MediaRecorder !== 'undefined';

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setRecordings(await listRecordings(songId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load recordings');
    } finally {
      setLoading(false);
    }
  }, [songId]);

  useEffect(() => {
    setTitle('');
    setRecordings([]);
    load();
  }, [load]);

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  useEffect(() => () => stopStream(), []);

  const handleUpload = async (blob: Blob, mime: string) => {
    if (blob.size > MAX_BYTES) {
      setError('That recording is over 20 MB — trim it or pick a shorter clip.');
      return;
    }
    try {
      setBusy(true);
      setError(null);
      await uploadRecording(songId, blob, mime, title.trim() || 'Take 1');
      setTitle('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const mime = (file.type || 'audio/webm').split(';')[0];
      handleUpload(file, mime);
    }
    event.target.value = '';
  };

  const toggleRecording = async () => {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    try {
      setError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = pickRecorderMime();
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      recorder.onstop = () => {
        setRecording(false);
        stopStream();
        const blob = new Blob(chunksRef.current, { type: mime });
        recorderRef.current = null;
        if (blob.size > 0) handleUpload(blob, mime);
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch (err) {
      setError(err instanceof Error && err.name === 'NotAllowedError'
        ? 'Microphone access was blocked by the browser.'
        : 'Could not start recording.');
      stopStream();
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this recording?')) return;
    try {
      setError(null);
      await deleteRecording(id);
      setRecordings((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <section className="song-recordings" aria-label="Recordings">
      <div className="song-recordings-header">
        <h3>Recordings{recordings.length ? ` (${recordings.length})` : ''}</h3>
        {isAuthenticated ? (
          <div className="song-recordings-actions">
            <input
              className="recording-title-input"
              type="text"
              placeholder="Name this take (optional)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
            />
            {canRecord && (
              <button type="button" className={`rec-btn ${recording ? 'recording' : 'primary'}`} onClick={toggleRecording} disabled={busy}>
                {recording ? '⏹ Stop' : '🎙 Record'}
              </button>
            )}
            <button type="button" className="rec-btn" onClick={() => fileInputRef.current?.click()} disabled={busy || recording}>
              {busy ? 'Uploading…' : '＋ Add audio'}
            </button>
            <input ref={fileInputRef} type="file" accept="audio/*" onChange={handleFileChange} hidden />
          </div>
        ) : (
          <span className="recordings-hint">Sign in to add your own take</span>
        )}
      </div>

      {error && <p className="recordings-error">{error}</p>}

      {loading ? (
        <p className="recordings-empty">Loading…</p>
      ) : recordings.length === 0 ? (
        <p className="recordings-empty">No recordings yet.</p>
      ) : (
        <ul className="recordings-list">
          {recordings.map((rec) => (
            <li key={rec.id} className="recording-item">
              <div className="recording-meta">
                <span className="recording-title">{rec.title}</span>
                <span className="recording-date">
                  {rec.createdAt ? new Date(rec.createdAt).toLocaleDateString() : ''}
                </span>
                {rec.canDelete && (
                  <button type="button" className="recording-delete" onClick={() => handleDelete(rec.id)} title="Delete recording">
                    ✕
                  </button>
                )}
              </div>
              <audio controls preload="none" src={recordingUrl(rec.id)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
