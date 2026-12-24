// js/voiceService.js
// Hybrid Offline-First Voice Dictation Service:
//  1. Native browser/OS SpeechRecognition (auto-detects local SODA pack; NEVER forces unsupported processLocally on Android)
//  2. Opt-in downloadable local Whisper Base/Small q8 model with silence gate & normalization (100% offline in Web Worker)

const ENGINE_KEY = 'neurolog_voice_engine'; // 'auto' | 'native' | 'whisper'
const WHISPER_MODEL_KEY = 'neurolog_whisper_model_v2'; // 'small' | 'base'
const WHISPER_READY_KEY = 'neurolog_whisper_ready_v2'; // stores downloaded model key ('small' | 'base') or ''

const getSpeechRecognitionCtor = () =>
    (typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)) || null;

const pickSupportedMimeType = () => {
    if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
    const candidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus'
    ];
    for (const mime of candidates) {
        try {
            if (MediaRecorder.isTypeSupported(mime)) return mime;
        } catch {}
    }
    return '';
};

// Downsample any decoded AudioBuffer to 16kHz mono Float32Array for Whisper
const audioBufferTo16kMono = async (audioBuffer) => {
    const targetRate = 16000;
    const duration = audioBuffer.duration;
    const frameCount = Math.max(1, Math.ceil(duration * targetRate));
    const offlineCtx = new OfflineAudioContext(1, frameCount, targetRate);
    const source = offlineCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(offlineCtx.destination);
    source.start(0);
    const rendered = await offlineCtx.startRendering();
    return new Float32Array(rendered.getChannelData(0));
};

/**
 * Pure PCM preprocessor for Whisper (exported for unit tests):
 *  - Rejects pure silence / hiss so Whisper cannot hallucinate on blank audio
 *  - Trims leading & trailing silence with ~150ms safety pad
 *  - Gently normalizes quiet mobile microphone input (max gain capped at 6x)
 */
export const preprocessPcmForWhisper = (pcm16k) => {
    if (!pcm16k || pcm16k.length < 3200) { // < 0.2s
        return { empty: true, audio: null, rms: 0 };
    }

    const FRAME = 320; // 20ms at 16kHz
    const frameCount = Math.floor(pcm16k.length / FRAME);
    if (frameCount === 0) return { empty: true, audio: null, rms: 0 };

    let maxRms = 0;
    let peak = 0;
    const rmsArr = new Float32Array(frameCount);

    for (let f = 0; f < frameCount; f++) {
        let sumSq = 0;
        const start = f * FRAME;
        for (let i = 0; i < FRAME; i++) {
            const v = pcm16k[start + i];
            const av = Math.abs(v);
            if (av > peak) peak = av;
            sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / FRAME);
        rmsArr[f] = rms;
        if (rms > maxRms) maxRms = rms;
    }

    // Silence threshold: skip if recording never rises clearly above noise floor
    if (maxRms < 0.008 || peak < 0.02) {
        return { empty: true, audio: null, rms: maxRms };
    }

    const activeThresh = Math.max(0.006, maxRms * 0.14);
    let firstFrame = -1;
    let lastFrame = -1;
    let activeFrames = 0;

    for (let f = 0; f < frameCount; f++) {
        if (rmsArr[f] >= activeThresh) {
            if (firstFrame === -1) firstFrame = f;
            lastFrame = f;
            activeFrames++;
        }
    }

    // Need at least ~160ms of real speech energy
    if (firstFrame === -1 || activeFrames < 8) {
        return { empty: true, audio: null, rms: maxRms };
    }

    const PAD = 8 * FRAME; // ~160ms padding on each side
    const trimStart = Math.max(0, firstFrame * FRAME - PAD);
    const trimEnd = Math.min(pcm16k.length, (lastFrame + 1) * FRAME + PAD);
    const trimmed = pcm16k.slice(trimStart, trimEnd);

    // Gentle normalization for quiet phone microphones (capped at 6x gain)
    let trimmedPeak = 0;
    for (let i = 0; i < trimmed.length; i++) {
        const av = Math.abs(trimmed[i]);
        if (av > trimmedPeak) trimmedPeak = av;
    }

    const gain = trimmedPeak > 0.01 ? Math.min(6, 0.85 / trimmedPeak) : 1;
    if (Math.abs(gain - 1) > 0.05) {
        for (let i = 0; i < trimmed.length; i++) {
            const scaled = trimmed[i] * gain;
            trimmed[i] = scaled > 1 ? 1 : scaled < -1 ? -1 : scaled;
        }
    }

    return { empty: false, audio: trimmed, rms: maxRms };
};

class VoiceServiceImpl {
    constructor() {
        this.enginePref = this._loadEnginePref();
        this.whisperModel = this._loadWhisperModel();
        this.downloadedModel = this._loadDownloadedModel();
        this.whisperDownloaded = Boolean(this.downloadedModel);
        this.whisperLoadedInMemory = false;
        this.whisperDownloading = false;
        this.whisperProgress = 0;

        // Cached native local-pack availability per BCP-47 tag (so start() stays synchronous for user gesture!)
        this._localNativeStatus = {};
        this._nativeLastFinal = '';

        this.worker = null;
        this.recognition = null;
        this.mediaRecorder = null;
        this.mediaStream = null;
        this.audioChunks = [];
        this.isRecording = false;
        this.isTranscribing = false;
        this.activeEngine = null;
        this.listeners = new Set();
        this._pendingResolve = null;
        this._pendingReject = null;
        this._transcriptCb = null;

        // Warm up local availability detection asynchronously without blocking UI
        if (typeof window !== 'undefined') {
            this.probeLocalNative('es');
            this.probeLocalNative('en');
        }
    }

    _loadEnginePref() {
        try {
            const v = localStorage.getItem(ENGINE_KEY);
            if (v === 'native' || v === 'whisper' || v === 'auto') return v;
        } catch {}
        return 'auto';
    }

    _loadWhisperModel() {
        try {
            const v = localStorage.getItem(WHISPER_MODEL_KEY);
            if (v === 'base' || v === 'small') return v;
        } catch {}
        return 'small';
    }

    _loadDownloadedModel() {
        try {
            const v = localStorage.getItem(WHISPER_READY_KEY);
            if (v === 'base' || v === 'small') return v;
        } catch {}
        return '';
    }

    _setDownloadedModel(modelKey) {
        const clean = modelKey === 'base' || modelKey === 'small' ? modelKey : '';
        this.downloadedModel = clean;
        this.whisperDownloaded = Boolean(clean);
        try {
            localStorage.setItem(WHISPER_READY_KEY, clean);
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
            typeof MediaRecorder !== 'undefined'
        );
    }

    getStatus() {
        return {
            enginePref: this.enginePref,
            whisperModel: this.whisperModel,
            downloadedModel: this.downloadedModel,
            hasNative: this.hasNativeSupport(),
            hasMic: this.hasMicSupport(),
            whisperDownloaded: this.whisperDownloaded,
            whisperLoadedInMemory: this.whisperLoadedInMemory,
            whisperDownloading: this.whisperDownloading,
            whisperProgress: this.whisperProgress,
            isRecording: this.isRecording,
            isTranscribing: this.isTranscribing,
            activeEngine: this.activeEngine,
            localNativeStatus: { ...this._localNativeStatus }
        };
    }

    setEnginePref(pref) {
        if (pref === 'auto' || pref === 'native' || pref === 'whisper') {
            this.enginePref = pref;
            try {
                localStorage.setItem(ENGINE_KEY, pref);
            } catch {}
            this.emit();
        }
    }

    setWhisperModel(modelKey) {
        if (modelKey !== 'base' && modelKey !== 'small') return;
        this.whisperModel = modelKey;
        try {
            localStorage.setItem(WHISPER_MODEL_KEY, modelKey);
        } catch {}
        this.emit();
    }

    _ensureWorker() {
        if (this.worker) return this.worker;
        this.worker = new Worker(new URL('./whisperWorker.js', import.meta.url), { type: 'module' });
        this.worker.addEventListener('message', (event) => {
            const msg = event.data || {};
            if (msg.type === 'download_progress') {
                this.whisperProgress = msg.percent || 0;
                this.emit();
            } else if (msg.type === 'ready') {
                this.whisperDownloading = false;
                this.whisperLoadedInMemory = true;
                this.whisperProgress = 100;
                this._setDownloadedModel(msg.modelKey || this.whisperModel);
                this.emit();
                if (this._pendingLoadResolve) {
                    this._pendingLoadResolve(true);
                    this._pendingLoadResolve = null;
                    this._pendingLoadReject = null;
                }
            } else if (msg.type === 'transcribing') {
                this.isTranscribing = true;
                this.emit();
            } else if (msg.type === 'result') {
                this.isTranscribing = false;
                this.whisperLoadedInMemory = true;
                this.emit();
                if (this._pendingResolve) {
                    this._pendingResolve(msg.text || '');
                    this._pendingResolve = null;
                    this._pendingReject = null;
                }
            } else if (msg.type === 'error') {
                this.whisperDownloading = false;
                this.isTranscribing = false;
                this.emit();
                const err = new Error(msg.message || 'VOICE_ERROR');
                if (this._pendingLoadReject) {
                    this._pendingLoadReject(err);
                    this._pendingLoadResolve = null;
                    this._pendingLoadReject = null;
                }
                if (this._pendingReject) {
                    this._pendingReject(err);
                    this._pendingResolve = null;
                    this._pendingReject = null;
                }
            }
        });
        return this.worker;
    }

    async downloadWhisperModel(modelKey = this.whisperModel) {
        if (this.whisperDownloading) return false;
        const chosen = modelKey === 'base' ? 'base' : 'small';
        this.setWhisperModel(chosen);
        this.whisperDownloading = true;
        this.whisperProgress = 1;
        this.emit();

        return new Promise((resolve, reject) => {
            this._pendingLoadResolve = resolve;
            this._pendingLoadReject = reject;
            const worker = this._ensureWorker();
            worker.postMessage({ type: 'load', modelKey: chosen });
        });
    }

    async deleteWhisperModel() {
        if (this.worker) {
            this.worker.terminate();
            this.worker = null;
        }
        this.whisperLoadedInMemory = false;
        this.whisperDownloading = false;
        this.whisperProgress = 0;
        this._setDownloadedModel('');

        try {
            if (typeof caches !== 'undefined') {
                const keys = await caches.keys();
                await Promise.all(
                    keys
                        .filter((k) => k.toLowerCase().includes('transformers'))
                        .map((k) => caches.delete(k))
                );
            }
        } catch {
            // Ignore cache cleanup errors
        }
        this.emit();
    }

    chooseEngine() {
        if (this.enginePref === 'whisper') {
            return this.whisperDownloaded && this.hasMicSupport() ? 'whisper' : 'need_whisper';
        }
        if (this.enginePref === 'native') {
            return this.hasNativeSupport() ? 'native' : 'unsupported';
        }
        // Auto mode: native when online (fast & accurate on Android/Desktop), local Whisper when offline
        if (!navigator.onLine && this.whisperDownloaded && this.hasMicSupport()) {
            return 'whisper';
        }
        if (this.hasNativeSupport()) return 'native';
        if (this.whisperDownloaded && this.hasMicSupport()) return 'whisper';
        if (this.hasMicSupport()) return 'need_whisper';
        return 'unsupported';
    }

    async start({ lang, onTranscript, onError }) {
        if (this.isRecording || this.isTranscribing) return false;
        const chosen = this.chooseEngine();

        if (chosen === 'need_whisper') {
            onError?.('NEED_WHISPER_DOWNLOAD');
            return false;
        }
        if (chosen === 'unsupported') {
            onError?.('UNSUPPORTED');
            return false;
        }

        this._transcriptCb = onTranscript;

        if (chosen === 'whisper') {
            return this._startWhisperRecording({ lang, onTranscript, onError });
        }

        const bcp47 = lang === 'en' ? 'en-US' : 'es-ES';
        const tryLocal = this._localNativeStatus[bcp47] === 'available';
        return this._startNativeRecognition({ lang, onTranscript, onError, forceLocal: tryLocal, didFallback: false });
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

            // ONLY set processLocally when verified available (Android Chrome breaks if forced true!)
            if (forceLocal && 'processLocally' in rec) {
                try {
                    rec.processLocally = true;
                } catch {
                    forceLocal = false;
                }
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
                        // Guard against Android Chrome occasionally re-emitting the exact same final segment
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
                console.warn('SpeechRecognition error:', code, { forceLocal, didFallback });
                if (code === 'aborted') return;

                // If on-device processLocally failed on this device, retry seamlessly with standard native engine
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

                if (code === 'not-allowed' || code === 'service-not-allowed') {
                    onError?.('MIC_DENIED');
                } else if (code === 'audio-capture') {
                    onError?.('AUDIO_CAPTURE');
                } else if (code === 'language-not-supported') {
                    onError?.('LANG_UNSUPPORTED');
                } else if (code === 'network') {
                    onError?.('OFFLINE_NATIVE_UNAVAILABLE');
                } else if (code === 'no-speech') {
                    onError?.('NO_SPEECH');
                } else {
                    onError?.('NATIVE_ERROR', code);
                }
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
            console.warn('SpeechRecognition start exception:', err);
            if (forceLocal && !didFallback) {
                return this._startNativeRecognition({ lang, onTranscript, onError, forceLocal: false, didFallback: true });
            }
            onError?.('NATIVE_ERROR', err?.message || '');
            return false;
        }
    }

    async _startWhisperRecording({ lang, onTranscript, onError }) {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true
                }
            });
            this.mediaStream = stream;
            this.audioChunks = [];
            this._whisperLang = lang;

            const mimeType = pickSupportedMimeType();
            const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
            this.mediaRecorder = recorder;

            recorder.addEventListener('dataavailable', (e) => {
                if (e.data && e.data.size > 0) this.audioChunks.push(e.data);
            });

            recorder.addEventListener('stop', async () => {
                const chunks = this.audioChunks;
                this.audioChunks = [];
                this._releaseStream();

                if (chunks.length === 0) {
                    this.isTranscribing = false;
                    this.emit();
                    return;
                }

                try {
                    this.isTranscribing = true;
                    this.emit();

                    const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' });
                    const arrayBuf = await blob.arrayBuffer();
                    const AudioCtx = window.AudioContext || window.webkitAudioContext;
                    const ctx = new AudioCtx();
                    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
                    await ctx.close();

                    const rawPcm16k = await audioBufferTo16kMono(decoded);
                    const prep = preprocessPcmForWhisper(rawPcm16k);
                    if (prep.empty || !prep.audio) {
                        this.isTranscribing = false;
                        this.emit();
                        onError?.('SILENCE_ONLY');
                        return;
                    }

                    const worker = this._ensureWorker();
                    const modelKey = this.downloadedModel || this.whisperModel;

                    const text = await new Promise((resolve, reject) => {
                        this._pendingResolve = resolve;
                        this._pendingReject = reject;
                        worker.postMessage(
                            { type: 'transcribe', audio: prep.audio, lang: this._whisperLang, modelKey },
                            [prep.audio.buffer]
                        );
                    });

                    if (text && text.trim()) {
                        onTranscript?.(text.trim(), true);
                    } else {
                        onError?.('NO_SPEECH');
                    }
                } catch (err) {
                    console.warn('Whisper transcribe error:', err);
                    this.isTranscribing = false;
                    this.emit();
                    onError?.('WHISPER_ERROR', err?.message || '');
                }
            });

            recorder.start(250);
            this.activeEngine = 'whisper';
            this.isRecording = true;
            this.emit();
            return true;
        } catch (err) {
            this._releaseStream();
            if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
                onError?.('MIC_DENIED');
            } else {
                onError?.('AUDIO_CAPTURE', err?.message || '');
            }
            return false;
        }
    }

    _releaseStream() {
        if (this.mediaStream) {
            this.mediaStream.getTracks().forEach((t) => t.stop());
            this.mediaStream = null;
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

        if (this.activeEngine === 'whisper' && this.mediaRecorder) {
            this.isRecording = false;
            this.activeEngine = null;
            try {
                if (this.mediaRecorder.state !== 'inactive') {
                    this.mediaRecorder.stop();
                } else {
                    this._releaseStream();
                }
            } catch {
                this._releaseStream();
            }
            this.mediaRecorder = null;
            this.emit();
        }
    }

    cancel() {
        if (this.recognition) {
            try { this.recognition.abort(); } catch {}
            this.recognition = null;
        }
        if (this.mediaRecorder) {
            this.audioChunks = [];
            try {
                if (this.mediaRecorder.state !== 'inactive') this.mediaRecorder.stop();
            } catch {}
            this.mediaRecorder = null;
        }
        this._releaseStream();
        this.isRecording = false;
        this.isTranscribing = false;
        this.activeEngine = null;
        this.emit();
    }
}

export const VoiceService = new VoiceServiceImpl();
