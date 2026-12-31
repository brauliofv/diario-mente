// js/voiceService.js
// Hybrid Offline-First Voice Dictation Service:
//  1. Telegram TinyASR (Apache 2.0, INT4 Zipformer + Silero VAD + TinyPar paragraph breaks) — primary recommended offline engine
//  2. Native browser/OS SpeechRecognition (safe Android fallback — never forces unsupported processLocally)

const ENGINE_KEY = 'neurolog_voice_engine_v3'; // 'auto' | 'tinyasr' | 'native'
const TINYASR_LANGS_KEY = 'neurolog_tinyasr_langs_v1'; // JSON array e.g. ["es","en"]
const MODEL_CACHE_NAME = 'neurolog-tinyasr-v1';

const TINYASR_CACHE_FILES = {
    vad: 'https://neurolog.local/tinyasr/silero_vad.onnx.gz',
    para: 'https://neurolog.local/tinyasr/tinypar.tpar.gz',
    es: 'https://neurolog.local/tinyasr/en-es-it-pt.tzf.gz',
    en: 'https://neurolog.local/tinyasr/en-ru-uk.tzf.gz'
};

const getSpeechRecognitionCtor = () =>
    (typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)) || null;

// Inline AudioWorklet resampler from official TinyASR web demo:
// Captures at device native rate and resamples to 16 kHz mono (40 ms / 640-sample chunks)
const WORKLET_CODE = `
class TinyAsrResampler extends AudioWorkletProcessor {
  constructor() {
    super();
    this.r = sampleRate / 16000;
    this.t = 0;
    this.p = 0;
    this.q = 0;
    this.o = [];
  }
  process(inputs) {
    const c = inputs[0] && inputs[0][0];
    if (!c) return true;
    const r = this.r, n = c.length, x = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      const a = j > 0 ? c[j - 1] : this.p;
      const b = c[j];
      const d = j + 1 < n ? c[j + 1] : c[j];
      x[j] = r >= 2 ? (a + b + d) / 3 : b;
    }
    let t = this.t;
    while (t < n - 1) {
      const k = Math.floor(t), f = t - k, a = k < 0 ? this.q : x[k];
      this.o.push(a + (x[k + 1] - a) * f);
      t += r;
    }
    this.t = t - n;
    this.p = c[n - 1];
    this.q = x[n - 1];
    if (this.o.length >= 640) {
      const out = Float32Array.from(this.o);
      this.o = [];
      this.port.postMessage(out, [out.buffer]);
    }
    return true;
  }
}
registerProcessor("tinyasr-resampler", TinyAsrResampler);
`;

class VoiceServiceImpl {
    constructor() {
        this.enginePref = this._loadEnginePref();
        this.downloadedLangs = this._loadDownloadedLangs();
        this.downloadingLang = null; // 'es' | 'en' | null
        this.downloadProgress = 0;

        this._localNativeStatus = {};
        this._nativeLastFinal = '';

        this.worker = null;
        this.recognition = null;
        this.mediaStream = null;
        this.audioCtx = null;
        this.workletUrl = null;
        this.isRecording = false;
        this.isTranscribing = false;
        this.activeEngine = null;
        this.listeners = new Set();

        this._pendingLoadResolve = null;
        this._pendingLoadReject = null;
        this._pendingStopResolve = null;
        this._streamCb = null;
        this._micToken = 0;

        if (typeof window !== 'undefined') {
            this.probeLocalNative('es');
            this.probeLocalNative('en');
            this._cleanupOldWhisperCache();
        }
    }

    _loadEnginePref() {
        try {
            const v = localStorage.getItem(ENGINE_KEY);
            if (v === 'auto' || v === 'tinyasr' || v === 'native') return v;
        } catch {}
        return 'auto';
    }

    _loadDownloadedLangs() {
        try {
            const parsed = JSON.parse(localStorage.getItem(TINYASR_LANGS_KEY) || '[]');
            if (Array.isArray(parsed)) {
                return parsed.filter((l) => l === 'es' || l === 'en');
            }
        } catch {}
        return [];
    }

    _saveDownloadedLangs() {
        try {
            localStorage.setItem(TINYASR_LANGS_KEY, JSON.stringify(this.downloadedLangs));
        } catch {}
    }

    _markLangDownloaded(langKey) {
        if ((langKey === 'es' || langKey === 'en') && !this.downloadedLangs.includes(langKey)) {
            this.downloadedLangs = [...this.downloadedLangs, langKey];
            this._saveDownloadedLangs();
        }
    }

    async _cleanupOldWhisperCache() {
        try {
            localStorage.removeItem('neurolog_whisper_downloaded');
            localStorage.removeItem('neurolog_whisper_ready_v2');
            localStorage.removeItem('neurolog_whisper_model_v2');
            if (typeof caches !== 'undefined') {
                const keys = await caches.keys();
                await Promise.all(
                    keys
                        .filter((k) => k.toLowerCase().includes('transformers'))
                        .map((k) => caches.delete(k))
                );
            }
        } catch {}
    }

    async probeLocalNative(lang) {
        const Ctor = getSpeechRecognitionCtor();
        if (!Ctor || typeof Ctor.available !== 'function') return 'unavailable';
        const bcp47 = lang === 'en' ? 'en-US' : 'es-ES';
        try {
            const state = await Ctor.available({ langs: [bcp47], processLocally: true });
            this._localNativeStatus[bcp47] = state;
            return state;
        } catch {
            this._localNativeStatus[bcp47] = 'unavailable';
            return 'unavailable';
        }
    }

    subscribe(fn) {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }

    emit() {
        const snapshot = this.getStatus();
        this.listeners.forEach((fn) => fn(snapshot));
    }

    hasNativeSupport() {
        return Boolean(getSpeechRecognitionCtor());
    }

    hasMicSupport() {
        return Boolean(
            typeof navigator !== 'undefined' &&
            navigator.mediaDevices &&
            navigator.mediaDevices.getUserMedia &&
            (typeof AudioContext !== 'undefined' || typeof webkitAudioContext !== 'undefined')
        );
    }

    isLangDownloaded(langKey) {
        const key = langKey === 'en' ? 'en' : 'es';
        return this.downloadedLangs.includes(key);
    }

    getStatus() {
        return {
            enginePref: this.enginePref,
            downloadedLangs: [...this.downloadedLangs],
            downloadingLang: this.downloadingLang,
            downloadProgress: this.downloadProgress,
            hasNative: this.hasNativeSupport(),
            hasMic: this.hasMicSupport(),
            isRecording: this.isRecording,
            isTranscribing: this.isTranscribing,
            activeEngine: this.activeEngine
        };
    }

    setEnginePref(pref) {
        if (pref === 'auto' || pref === 'tinyasr' || pref === 'native') {
            this.enginePref = pref;
            try {
                localStorage.setItem(ENGINE_KEY, pref);
            } catch {}
            this.emit();
        }
    }

    _ensureWorker() {
        if (this.worker) return this.worker;
        this.worker = new Worker(new URL('./tinyasrWorker.js', import.meta.url), { type: 'module' });
        this.worker.addEventListener('message', (event) => {
            const msg = event.data || {};
            if (msg.type === 'download_progress') {
                this.downloadProgress = msg.percent || 0;
                this.emit();
            } else if (msg.type === 'ready') {
                this.downloadingLang = null;
                this.downloadProgress = 100;
                this._markLangDownloaded(msg.langKey);
                this.emit();
                if (this._pendingLoadResolve) {
                    this._pendingLoadResolve(true);
                    this._pendingLoadResolve = null;
                    this._pendingLoadReject = null;
                }
            } else if (msg.type === 'events') {
                this._streamCb?.(msg.committed || '', msg.interim || '', Boolean(msg.isFinal));
            } else if (msg.type === 'stopped') {
                this.isTranscribing = false;
                this.emit();
                if (this._pendingStopResolve) {
                    this._pendingStopResolve(msg.text || '');
                    this._pendingStopResolve = null;
                }
            } else if (msg.type === 'error') {
                this.downloadingLang = null;
                this.isTranscribing = false;
                this.emit();
                const err = new Error(msg.message || 'TINYASR_ERROR');
                const hadPendingLoad = Boolean(this._pendingLoadReject);
                if (this._pendingLoadReject) {
                    this._pendingLoadReject(err);
                    this._pendingLoadResolve = null;
                    this._pendingLoadReject = null;
                }
                if (this._pendingStopResolve) {
                    this._pendingStopResolve('');
                    this._pendingStopResolve = null;
                }
                if (!hadPendingLoad) {
                    this._errorCb?.('TINYASR_ERROR', msg.message);
                }
            }
        });
        return this.worker;
    }

    async downloadModel(langKey) {
        const key = langKey === 'en' ? 'en' : 'es';
        if (this.downloadingLang) return false;
        this.downloadingLang = key;
        this.downloadProgress = 1;
        this.emit();

        return new Promise((resolve, reject) => {
            this._pendingLoadResolve = resolve;
            this._pendingLoadReject = reject;
            const worker = this._ensureWorker();
            worker.postMessage({ type: 'load', langKey: key });
        });
    }

    async deleteModel(langKey) {
        const key = langKey === 'en' ? 'en' : 'es';
        this.downloadedLangs = this.downloadedLangs.filter((l) => l !== key);
        this._saveDownloadedLangs();

        if (this.worker) {
            this.worker.terminate();
            this.worker = null;
        }

        try {
            if (typeof caches !== 'undefined') {
                const cache = await caches.open(MODEL_CACHE_NAME);
                await cache.delete(TINYASR_CACHE_FILES[key]);
                if (this.downloadedLangs.length === 0) {
                    await cache.delete(TINYASR_CACHE_FILES.vad);
                    await cache.delete(TINYASR_CACHE_FILES.para);
                    await caches.delete(MODEL_CACHE_NAME);
                }
            }
        } catch {}

        this.emit();
    }

    chooseEngine(lang = 'es') {
        const key = lang === 'en' ? 'en' : 'es';
        const hasLang = this.isLangDownloaded(key) && this.hasMicSupport();

        if (this.enginePref === 'tinyasr') {
            return hasLang ? 'tinyasr' : 'need_tinyasr';
        }
        if (this.enginePref === 'native') {
            return this.hasNativeSupport() ? 'native' : 'unsupported';
        }
        // Auto: TinyASR is the PRIMARY recommended offline engine whenever the language pack is ready
        if (hasLang) return 'tinyasr';
        if (this.hasNativeSupport() && navigator.onLine) return 'native';
        if (this.hasMicSupport()) return 'need_tinyasr';
        if (this.hasNativeSupport()) return 'native';
        return 'unsupported';
    }

    async start({ lang, onTranscript, onStreamUpdate, onError }) {
        if (this.isRecording || this.isTranscribing) return false;
        const langKey = lang === 'en' ? 'en' : 'es';
        const chosen = this.chooseEngine(langKey);

        if (chosen === 'need_tinyasr') {
            onError?.('NEED_TINYASR_DOWNLOAD');
            return false;
        }
        if (chosen === 'unsupported') {
            onError?.('UNSUPPORTED');
            return false;
        }

        this._errorCb = onError;
        this._streamCb = onStreamUpdate;

        if (chosen === 'tinyasr') {
            return this._startTinyAsrRecording({ langKey, onError });
        }

        const bcp47 = langKey === 'en' ? 'en-US' : 'es-ES';
        const tryLocal = this._localNativeStatus[bcp47] === 'available';
        return this._startNativeRecognition({ lang: langKey, onTranscript, onError, forceLocal: tryLocal, didFallback: false });
    }

    async _openMicWorklet(raw, onChunk) {
        const stream = await navigator.mediaDevices.getUserMedia({
            audio: raw
                ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
                : true
        });
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const ctx = new AudioCtx();
        if (!this.workletUrl) {
            this.workletUrl = URL.createObjectURL(new Blob([WORKLET_CODE], { type: 'text/javascript' }));
        }
        await ctx.audioWorklet.addModule(this.workletUrl);
        const src = ctx.createMediaStreamSource(stream);
        const node = new AudioWorkletNode(ctx, 'tinyasr-resampler');
        node.port.onmessage = (ev) => onChunk(ev.data);
        src.connect(node);
        if (ctx.state === 'suspended') await ctx.resume();
        return { stream, ctx };
    }

    async _startTinyAsrRecording({ langKey, onError }) {
        const token = ++this._micToken;
        try {
            const worker = this._ensureWorker();
            let raw = true;
            let heard = 0;
            let peak = 0;

            const onChunk = (x) => {
                if (this._micToken !== token || !this.isRecording) return;
                for (let i = 0; i < x.length; i++) {
                    const av = Math.abs(x[i]);
                    if (av > peak) peak = av;
                }
                heard += x.length;

                // Some Android devices deliver zeros with raw mic constraints — retry smoothly with browser processing
                if (raw && heard >= 2 * 16000 && peak < 0.001) {
                    raw = false;
                    heard = 0;
                    this._releaseMic();
                    this._openMicWorklet(false, onChunk)
                        .then(({ stream, ctx }) => {
                            if (this._micToken === token && this.isRecording) {
                                this.mediaStream = stream;
                                this.audioCtx = ctx;
                            } else {
                                stream.getTracks().forEach((t) => t.stop());
                                ctx.close().catch(() => {});
                            }
                        })
                        .catch((err) => onError?.('AUDIO_CAPTURE', err?.message || ''));
                }

                worker.postMessage({ type: 'audio', x }, [x.buffer]);
            };

            const { stream, ctx } = await this._openMicWorklet(true, onChunk);
            if (this._micToken !== token) {
                stream.getTracks().forEach((t) => t.stop());
                ctx.close().catch(() => {});
                return false;
            }

            this.mediaStream = stream;
            this.audioCtx = ctx;
            this.activeEngine = 'tinyasr';
            this.isRecording = true;
            worker.postMessage({ type: 'start', langKey });
            this.emit();
            return true;
        } catch (err) {
            this._releaseMic();
            if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
                onError?.('MIC_DENIED');
            } else {
                onError?.('AUDIO_CAPTURE', err?.message || '');
            }
            return false;
        }
    }

    _startNativeRecognition({ lang, onTranscript, onError, forceLocal = false, didFallback = false }) {
        const Ctor = getSpeechRecognitionCtor();
        if (!Ctor) {
            onError?.('UNSUPPORTED');
            return false;
        }

        try {
            const rec = new Ctor();
            rec.lang = lang === 'en' ? 'en-US' : 'es-ES';
            rec.continuous = true;
            rec.interimResults = true;
            rec.maxAlternatives = 1;
            this._nativeLastFinal = '';

            if (forceLocal && 'processLocally' in rec) {
                try { rec.processLocally = true; } catch { forceLocal = false; }
            }

            let retriedWithoutLocal = false;

            rec.onresult = (event) => {
                let finalText = '';
                let interimText = '';
                for (let i = event.resultIndex; i < event.results.length; i++) {
                    const res = event.results[i];
                    const chunk = (res[0]?.transcript || '').trim();
                    if (!chunk) continue;
                    if (res.isFinal) {
                        if (chunk !== this._nativeLastFinal) {
                            finalText = finalText ? `${finalText} ${chunk}` : chunk;
                            this._nativeLastFinal = chunk;
                        }
                    } else {
                        interimText = interimText ? `${interimText} ${chunk}` : chunk;
                    }
                }
                if (finalText) onTranscript?.(finalText, true);
                else if (interimText) onTranscript?.(interimText, false);
            };

            rec.onerror = (event) => {
                const code = event?.error || 'unknown';
                if (code === 'aborted') return;

                if (
                    forceLocal &&
                    !didFallback &&
                    (code === 'language-not-supported' || code === 'service-not-allowed' || code === 'network' || code === 'not-allowed')
                ) {
                    retriedWithoutLocal = true;
                    this._localNativeStatus[rec.lang] = 'unavailable';
                    try { rec.abort(); } catch {}
                    this.recognition = null;
                    this._startNativeRecognition({ lang, onTranscript, onError, forceLocal: false, didFallback: true });
                    return;
                }

                this.isRecording = false;
                this.activeEngine = null;
                this.recognition = null;
                this.emit();

                if (code === 'not-allowed' || code === 'service-not-allowed') onError?.('MIC_DENIED');
                else if (code === 'audio-capture') onError?.('AUDIO_CAPTURE');
                else if (code === 'language-not-supported') onError?.('LANG_UNSUPPORTED');
                else if (code === 'network') onError?.('OFFLINE_NATIVE_UNAVAILABLE');
                else if (code === 'no-speech') onError?.('NO_SPEECH');
                else onError?.('NATIVE_ERROR', code);
            };

            rec.onend = () => {
                if (retriedWithoutLocal) return;
                if (this.activeEngine === 'native' && this.recognition === rec) {
                    this.isRecording = false;
                    this.activeEngine = null;
                    this.recognition = null;
                    this.emit();
                }
            };

            rec.start();
            this.recognition = rec;
            this.activeEngine = 'native';
            this.isRecording = true;
            this.emit();
            return true;
        } catch (err) {
            if (forceLocal && !didFallback) {
                return this._startNativeRecognition({ lang, onTranscript, onError, forceLocal: false, didFallback: true });
            }
            onError?.('NATIVE_ERROR', err?.message || '');
            return false;
        }
    }

    _releaseMic() {
        if (this.mediaStream) {
            this.mediaStream.getTracks().forEach((t) => t.stop());
            this.mediaStream = null;
        }
        if (this.audioCtx) {
            this.audioCtx.close().catch(() => {});
            this.audioCtx = null;
        }
    }

    stop() {
        if (this.activeEngine === 'native' && this.recognition) {
            this.isRecording = false;
            this.activeEngine = null;
            try { this.recognition.stop(); } catch {}
            this.recognition = null;
            this.emit();
            return;
        }

        if (this.activeEngine === 'tinyasr') {
            this._micToken++;
            this.isRecording = false;
            this.isTranscribing = true;
            this.activeEngine = null;
            this._releaseMic();
            this.emit();
            if (this.worker) {
                this._pendingStopResolve = () => {};
                this.worker.postMessage({ type: 'stop' });
            } else {
                this.isTranscribing = false;
                this.emit();
            }
        }
    }

    cancel() {
        this._micToken++;
        if (this.recognition) {
            try { this.recognition.abort(); } catch {}
            this.recognition = null;
        }
        if (this.worker && this.activeEngine === 'tinyasr') {
            this.worker.postMessage({ type: 'cancel' });
        }
        this._releaseMic();
        this._errorCb = null;
        this._streamCb = null;
        this.isRecording = false;
        this.isTranscribing = false;
        this.activeEngine = null;
        this.emit();
    }
}

export const VoiceService = new VoiceServiceImpl();
