// Text to Speech (TOOL-115): type or paste text and hear it read aloud. Natural voices come from
// a small speech model that runs on the device (English, American and British voices); the
// browser's own voices are the instant option, in any language they offer. Long text is read
// sentence by sentence with the current sentence highlighted; with natural voices the whole
// reading downloads as one WAV or MP3 file.
import { useEffect, useMemo, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, ErrorText, Field, Meter, Note, Panel, Row, Segmented, Slider, Stack, Warning, downloadBlob } from '../../components/ds';
import { useModel } from '../../lib/ai-runtime';
import { modelHost, servedBySite } from '../../lib/ai-models';
import { assetUrl, toolsConfig } from '../../config';
import { fixed } from '../../lib/bytes';
import { MARKS, tu } from '../../components/ui';
import en from '../../i18n/en/text-to-speech';
import { SAMPLE_RATE, sentences, wav } from '../../lib/tts';
import { languageName, messages } from '../../i18n';
import { detect } from '../../lib/translate';
import { countWords } from '../../lib/words';
import { errorText } from '../../i18n/error-text';

const t = messages('text-to-speech', en);

type Engine = 'natural' | 'browser';
interface Sentence { text: string; start: number; end: number }

export const VOICES = [
  { id: 'af_heart', name: 'Heart', kind: 'americanFemale' },
  { id: 'am_michael', name: 'Michael', kind: 'americanMale' },
  { id: 'af_bella', name: 'Bella', kind: 'americanFemale' },
  { id: 'am_fenrir', name: 'Fenrir', kind: 'americanMale' },
  { id: 'bf_emma', name: 'Emma', kind: 'britishFemale' },
  { id: 'bm_george', name: 'George', kind: 'britishMale' },
] as const;
const MODEL = 'tts-voice-v1';
const LEXICON = { us: { id: 'tts-lexicon-us-v1', files: ['misaki/data/us_gold.json', 'misaki/data/us_silver.json'] }, gb: { id: 'tts-lexicon-gb-v1', files: ['misaki/data/gb_gold.json', 'misaki/data/gb_silver.json'] } };
/** Silence between sentences, in seconds. */
const GAP = 0.18;

/** The speech model, in a worker. */
class Speaker {
  private worker = new Worker(new URL('../../lib/tts.worker.ts', import.meta.url), { type: 'module' });
  key = '';
  open(british: boolean): Promise<void> {
    const lex = british ? LEXICON.gb : LEXICON.us;
    this.key = lex.id;
    return new Promise((resolve, reject) => {
      this.worker.onmessage = (e) => { if (e.data.type === 'opened') resolve(); else if (e.data.type === 'error') reject(new Error(errorText(e.data.error))); };
      this.worker.onerror = (e) => reject(new Error(e.message || t('notStarted')));
      this.worker.postMessage({ type: 'open', model: MODEL, lexicon: lex, british, ortBase: new URL(assetUrl('vendor/ort/'), location.href).href });
    });
  }
  run(list: string[], voice: string, speed: number, onAudio: (i: number, samples: Float32Array) => void): Promise<{ seconds: number; cancelled: boolean }> {
    return new Promise((resolve, reject) => {
      this.worker.onmessage = (e) => {
        const d = e.data;
        if (d.type === 'audio') onAudio(d.index, d.samples);
        else if (d.type === 'done') resolve(d);
        else if (d.type === 'error') reject(new Error(errorText(d.error)));
      };
      this.worker.postMessage({ type: 'run', sentences: list, voice, speed });
    });
  }
  cancel() { this.worker.postMessage({ type: 'cancel' }); }
  close() { this.worker.terminate(); }
}

/**
 * Plays sentences as they arrive, one after another, and says which one is playing. Sentences
 * not made yet are waited for. Play can start at any sentence.
 */
class Player {
  private ctx: AudioContext | null = null;
  private sources: AudioBufferSourceNode[] = [];
  private starts: { i: number; at: number; end: number }[] = [];
  private next = 0;
  private t = 0;
  buffers: (Float32Array | undefined)[] = [];
  total = 0;
  constructor(private onIndex: (i: number) => void, private onEnd: () => void) {}
  get playing() { return !!this.ctx && this.ctx.state === 'running'; }
  get active() { return !!this.ctx; }
  add(i: number, samples: Float32Array) { this.buffers[i] = samples; if (this.ctx) this.schedule(); }
  async play(from = 0) {
    this.stop();
    const ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
    this.ctx = ctx;
    this.next = from;
    this.t = ctx.currentTime + 0.05;
    this.schedule();
    const tick = () => {
      if (this.ctx !== ctx) return;
      const now = ctx.currentTime;
      const cur = this.starts.find((s) => now >= s.at && now < s.end + GAP);
      if (cur) this.onIndex(cur.i);
      if (this.next >= this.total && this.starts.length && now >= this.starts[this.starts.length - 1].end) { this.stop(); this.onEnd(); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    await ctx.resume();
  }
  private schedule() {
    const ctx = this.ctx!;
    while (this.next < this.total && this.buffers[this.next]) {
      const data = this.buffers[this.next]!;
      if (data.length) {
        const buf = ctx.createBuffer(1, data.length, SAMPLE_RATE);
        buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        const at = Math.max(this.t, ctx.currentTime + 0.02);
        src.start(at);
        this.sources.push(src);
        this.starts.push({ i: this.next, at, end: at + buf.duration });
        this.t = at + buf.duration + GAP;
      }
      this.next++;
    }
  }
  pause() { void this.ctx?.suspend(); }
  resume() { void this.ctx?.resume(); }
  stop() {
    for (const s of this.sources) { try { s.stop(); } catch { /* not started */ } }
    this.sources = []; this.starts = [];
    void this.ctx?.close();
    this.ctx = null;
  }
}

/** All sentences as one recording, with the same pauses as playback. */
function joinAudio(buffers: Float32Array[]): Float32Array {
  const gap = Math.round(GAP * SAMPLE_RATE);
  const out = new Float32Array(buffers.reduce((a, b) => a + b.length + gap, 0));
  let o = 0;
  for (const b of buffers) { out.set(b, o); o += b.length + gap; }
  return out;
}

/** "1:05". Rounded first, so 59.7 is 1:00 and not 0:60. */
const fmt = (s: number) => { const r = Math.round(s); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`; };

export default function TextToSpeech() {
  const [engine, setEngine] = useState<Engine>('natural');
  const [text, setText] = useState('');
  const [voice, setVoice] = useState<string>(VOICES[0].id);
  const [browserVoice, setBrowserVoice] = useState('');
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speed, setSpeed] = useState(1);
  const [parts, setParts] = useState<Sentence[]>([]);
  const [current, setCurrent] = useState(-1);
  const [state, setState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState(0);
  const [audio, setAudio] = useState<{ wav: Blob; seconds: number } | null>(null);
  const [mp3Busy, setMp3Busy] = useState(false);
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const model = useModel(MODEL);
  const british = voice.startsWith('b');
  const lexUs = useModel(LEXICON.us.id);
  const lexGb = useModel(LEXICON.gb.id);
  const lex = british ? lexGb : lexUs;
  const ready = model.status === 'ready' && lex.status === 'ready';
  const speaker = useRef<Speaker | null>(null);
  const player = useRef<Player | null>(null);
  const reading = useRef<{ text: string; voice: string; speed: number } | null>(null);

  useEffect(() => () => { speaker.current?.close(); player.current?.stop(); if ('speechSynthesis' in window) speechSynthesis.cancel(); }, []);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const load = () => setBrowserVoices(speechSynthesis.getVoices());
    load();
    speechSynthesis.addEventListener('voiceschanged', load);
    return () => speechSynthesis.removeEventListener('voiceschanged', load);
  }, []);

  const lang = useMemo(() => (text.trim().length > 20 ? detect(text) : null), [text]);
  const notEnglish = engine === 'natural' && lang && lang !== 'en';
  const words = countWords(text);

  // Browser voices, best match for the text's language first.
  const sortedVoices = useMemo(() => {
    const want = lang ?? (navigator.language || 'en').slice(0, 2);
    return [...browserVoices].sort((a, b) => Number(b.lang.startsWith(want)) - Number(a.lang.startsWith(want)) || a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
  }, [browserVoices, lang]);
  const chosenBrowser = sortedVoices.find((v) => v.voiceURI === browserVoice) ?? sortedVoices[0];

  const stopAll = () => {
    speaker.current?.cancel();
    player.current?.stop();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    setState('idle'); setCurrent(-1);
  };

  // Changing the text, voice or speed means the recording no longer matches.
  useEffect(() => {
    const r = reading.current;
    if (r && (r.text !== text || r.voice !== voice || r.speed !== speed)) { stopAll(); setAudio(null); setParts([]); reading.current = null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, voice, speed, engine]);

  const speakNatural = async () => {
    setError(''); setInfo(''); setAudio(null);
    const list = sentences(text);
    if (!list.length) return;
    setParts(list); setMade(0); setMaking(true);
    reading.current = { text, voice, speed };
    const p = new Player(setCurrent, () => { setState('idle'); setCurrent(-1); });
    p.total = list.length;
    player.current?.stop();
    player.current = p;
    // Start the audio now, while the click still counts: browsers only allow sound after one.
    void p.play(0);
    setState('playing');
    try {
      const key = british ? LEXICON.gb.id : LEXICON.us.id;
      if (speaker.current?.key !== key) {
        speaker.current?.close();
        speaker.current = new Speaker();
        setInfo(t('starting'));
        await speaker.current.open(british);
        setInfo('');
      }
      const r = await speaker.current.run(list.map((s) => s.text), voice, speed, (i, samples) => { p.add(i, samples); setMade(i + 1); });
      if (r.cancelled) { p.total = p.buffers.length; setInfo(t('stopped')); return; } // what was made can still be played
      const all = joinAudio(p.buffers.map((b) => b ?? new Float32Array(0)));
      const seconds = all.length / SAMPLE_RATE;
      setAudio({ wav: new Blob([wav(all) as Uint8Array<ArrayBuffer>], { type: 'audio/wav' }), seconds });
      setInfo(t('made', { time: fmt(seconds), seconds: fixed(r.seconds, 1), speed: fixed(seconds / r.seconds, 1) }));
    } catch (e) {
      setError((e as Error).message); setInfo('');
      p.stop(); setState('idle');
      speaker.current?.close(); speaker.current = null;
    } finally {
      setMaking(false);
    }
  };

  const speakBrowser = (from = 0) => {
    setError(''); setInfo('');
    speechSynthesis.cancel();
    const list = from === 0 || !parts.length ? sentences(text) : parts;
    if (!list.length) return;
    setParts(list);
    reading.current = { text, voice, speed };
    list.slice(from).forEach((s, k) => {
      const u = new SpeechSynthesisUtterance(s.text);
      if (chosenBrowser) { u.voice = chosenBrowser; u.lang = chosenBrowser.lang; }
      u.rate = speed;
      u.onstart = () => setCurrent(from + k);
      if (from + k === list.length - 1) u.onend = () => { setState('idle'); setCurrent(-1); };
      u.onerror = (e) => { if (e.error !== 'canceled' && e.error !== 'interrupted') setError(t('voiceStopped', { reason: e.error })); };
      speechSynthesis.speak(u);
    });
    setState('playing');
  };

  const play = () => {
    if (state === 'paused') {
      if (engine === 'natural') player.current?.resume(); else speechSynthesis.resume();
      setState('playing');
      return;
    }
    if (engine === 'browser') { speakBrowser(); return; }
    // The same text, voice and speed again: replay what was made.
    const p = player.current;
    if (p && audio && reading.current?.text === text && reading.current.voice === voice && reading.current.speed === speed) {
      void p.play(0); setState('playing');
    } else void speakNatural();
  };
  const pause = () => {
    if (engine === 'natural') player.current?.pause(); else speechSynthesis.pause();
    setState('paused');
  };
  const jump = (i: number) => {
    if (engine === 'browser') { speakBrowser(i); return; }
    if (!player.current) return;
    void player.current.play(i); setState('playing');
  };

  const saveMp3 = async () => {
    if (!audio) return;
    setMp3Busy(true); setError('');
    try {
      const { convert } = await import('../../lib/video');
      const r = await convert(new File([audio.wav], 'speech.wav', { type: 'audio/wav' }), 'mp3', { audio: { bitrate: 128000 } });
      downloadBlob(r.blob, `${t('fileName')}.mp3`);
    } catch (e) {
      setError(t('mp3Failed', { reason: (e as Error).message.replace(/\.$/, '') }));
    }
    setMp3Busy(false);
  };

  const canPlay = !!text.trim() && (engine === 'browser' ? 'speechSynthesis' in window && !!chosenBrowser : ready);

  return (
    <Stack>
      {toolsConfig().language !== 'en' && engine === 'natural' && <Warning data-testid="tts-english">{t.rich('english', MARKS)}</Warning>}
      <Segmented label={t('voiceType')} value={engine} onChange={(e) => { stopAll(); setEngine(e); }} options={[{ value: 'natural', label: t('natural') }, { value: 'browser', label: t('browser') }]} />

      <Panel className="stack">
        {engine === 'natural' ? (
          <>
            <Row align="end">
              <Field label={t('voice')} htmlFor="tts-voice">
                <select id="tts-voice" value={voice} onChange={(e) => setVoice(e.target.value)}>
                  {VOICES.map((v) => <option key={v.id} value={v.id}>{t(v.kind, { name: v.name })}</option>)}
                </select>
              </Field>
              <Slider id="tts-speed" label={t('speed')} unit="×" min={0.5} max={2} step={0.1} value={speed} onValue={setSpeed} />
            </Row>
            <ModelPanel model={model} />
            {model.status === 'ready' && lex.status !== 'ready' && <ModelPanel model={lex} />}
            {model.status !== 'ready' && lex.status !== 'ready' && <Note className="muted small">{t(servedBySite(lex.spec) ? (british ? 'britishHere' : 'americanHere') : british ? 'britishFrom' : 'americanFrom', { size: tu('megabytes', { size: fixed(lex.total / 2 ** 20, 0) }), host: modelHost(lex.spec) })}</Note>}
          </>
        ) : 'speechSynthesis' in window ? (
          <Row align="end">
            <Field label={t('voice')} htmlFor="tts-bvoice">
              <select id="tts-bvoice" value={chosenBrowser?.voiceURI ?? ''} onChange={(e) => setBrowserVoice(e.target.value)}>
                {sortedVoices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
              </select>
            </Field>
            <Slider id="tts-speed" label={t('speed')} unit="×" min={0.5} max={2} step={0.1} value={speed} onValue={setSpeed} />
          </Row>
        ) : <Note>{t('noBrowserVoices')}</Note>}
        {engine === 'browser' && <Note className="muted small">{t('aboutBrowser')}</Note>}
      </Panel>

      <Field label={t('text')} htmlFor="tts-text">
        <textarea id="tts-text" rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('typeHere')} />
      </Field>
      {notEnglish && <Note>{t('notEnglish', { language: languageName(lang!) })}</Note>}

      <Row>
        {state === 'playing'
          ? <Button variant="primary" icon="pause" onClick={pause}>{t('pause')}</Button>
          : <Button variant="primary" icon="speak" onClick={play} disabled={!canPlay || (making && state === 'idle')}>{t(state === 'paused' ? 'resume' : 'readAloud')}</Button>}
        {(state !== 'idle' || making) && <Button icon="stop" onClick={stopAll}>{tu('stop')}</Button>}
        {words > 0 && <span className="muted small">{t('words', { n: words, time: fmt((words / 160) / speed * 60) })}</span>}
      </Row>
      {making && parts.length > 1 && <Meter value={made / parts.length} label={t('making')} />}
      {error && <ErrorText>{error}</ErrorText>}
      {info && <Note className="muted small" aria-live="polite" data-testid="tts-info">{info}</Note>}

      {parts.length > 0 && (
        <Panel className="tts-reading" data-testid="tts-reading">
          <p className="small muted">{t('selectSentence')}</p>
          <p>
            {parts.map((s, i) => (
              <span key={i}>
                <button type="button" className={'tts-sentence' + (i === current ? ' current' : '')} aria-current={i === current ? 'true' : undefined} onClick={() => jump(i)} disabled={engine === 'natural' && !player.current?.buffers[i]}>{s.text}</button>{' '}
              </span>
            ))}
          </p>
        </Panel>
      )}

      {audio && engine === 'natural' && (
        <Panel result className="stack" data-testid="tts-result">
          <Row>
            <Button variant="primary" icon="download" onClick={() => downloadBlob(audio.wav, `${t('fileName')}.wav`)}>{tu('downloadAs', { format: 'WAV' })}</Button>
            <Button icon="download" onClick={saveMp3} disabled={mp3Busy}>{mp3Busy ? t('makingMp3') : tu('downloadAs', { format: 'MP3' })}</Button>
            <span className="muted small">{t('length', { time: fmt(audio.seconds), size: tu('megabytes', { size: fixed(audio.wav.size / 2 ** 20, 1) }) })}</span>
          </Row>
        </Panel>
      )}
      <Note className="muted small">{t('about')}</Note>
    </Stack>
  );
}
