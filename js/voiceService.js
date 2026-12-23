// js/voiceService.js
// Hybrid Offline-First Voice Dictation Service:
//  1. Native browser/OS SpeechRecognition (prefers local on-device processing when available)
//  2. Opt-in downloadable local Whisper model (runs 100% offline in Web Worker + cached in browser)

const ENGINE_KEY = 'neurolog_voice_engine'; // 'auto' | 'native' | 'whisper'
const WHISPER_READY_KEY = 'neurolog_whisper_downloaded';

const getSpeechRecognitionCtor = () =>
    window.SpeechRecognition || window.webkitSpeechRecognition || null;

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
    return rendered.getChannelData(0);
};

class VoiceServiceImpl {
    constructor() {
        this.enginePref = this._loadEnginePref();
        this.whisperDownloaded = this._loadWhisperFlag();
        this.whisperLoadedInMemory = false;
        this.whisperDownloading = false;
        this.whisperProgress = 0;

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
    }

    _loadEnginePref() {
        try {
            const v = localStorage.getItem(ENGINE_KEY);
            if (v === 'native' || v === 'whisper' || v === 'auto') return v;
        } catch {}
        return 'auto';
    }

    _loadWhisperFlag() {
        try {
            return localStorage.getItem(WHISPER_READY_KEY) === '1';
        } catch {
            return false;
        }
    }

    _setWhisperFlag(val) {
        this.whisperDownloaded = Boolean(val);
        try {
            localStorage.setItem(WHISPER_READY_KEY, val ? '1' : '0');
        } catch {}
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
        return Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== 'undefined');
    }

    getStatus() {
        return {
            enginePref: this.enginePref,
            hasNative: this.hasNativeSupport(),
            hasMic: this.hasMicSupport(),
            whisperDownloaded: this.whisperDownloaded,
            whisperLoadedInMemory: this.whisperLoadedInMemory,
            whisperDownloading: this.whisperDownloading,
            whisperProgress: this.whisperProgress,
            isRecording: this.isRecording,
            isTranscribing: this.isTranscribing,
            activeEngine: this.activeEngine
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
                this._setWhisperFlag(true);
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
                this._setWhisperFlag(true);
                this.emit();
                if (this._transcriptCb) {
                    this._transcriptCb(msg.text || '', true);
                }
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

    async downloadWhisperModel() {
        if (this.whisperDownloading) return false;
        this.whisperDownloading = true;
        this.whisperProgress = 1;
        this.emit();

        return new Promise((resolve, reject) => {
            this._pendingLoadResolve = resolve;
            this._pendingLoadReject = reject;
            const worker = this._ensureWorker();
            worker.postMessage({ type: 'load' });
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
        this._setWhisperFlag(false);

        try {
            if ('caches' in window) {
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
        // Auto mode: prefer downloaded local Whisper when offline or guaranteed local; else native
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
            return this._startWhisperRecording({ lang, onError });
        }
        return this._startNativeRecognition({ lang, onTranscript, onError });
    }

    _startNativeRecognition({ lang, onTranscript, onError }) {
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
            // Prefer on-device local processing if the browser implements it
            if ('processLocally' in rec) {
                try { rec.processLocally = true; } catch {}
            }

            rec.onresult = (event) => {
                let finalText = '';
                let interimText = '';
                for (let i = event.resultIndex; i < event.results.length; i++) {
                    const chunk = event.results[i][0]?.transcript || '';
                    if (event.results[i].isFinal) finalText += chunk;
                    else interimText += chunk;
                }
                if (finalText) onTranscript?.(finalText.trim(), true);
                else if (interimText) onTranscript?.(interimText.trim(), false);
            };

            rec.onerror = (event) => {
                const code = event?.error || 'unknown';
                if (code === 'aborted') return;
                this.isRecording = false;
                this.activeEngine = null;
                this.emit();
                if (code === 'not-allowed' || code === 'service-not-allowed') {
                    onError?.('MIC_DENIED');
                } else if (code === 'network') {
                    onError?.('OFFLINE_NATIVE_UNAVAILABLE');
                } else if (code === 'no-speech') {
                    onError?.('NO_SPEECH');
                } else {
                    onError?.('NATIVE_ERROR');
                }
            };

            rec.onend = () => {
                if (this.activeEngine === 'native') {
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
        } catch {
            onError?.('NATIVE_ERROR');
            return false;
        }
    }

    async _startWhisperRecording({ lang, onError }) {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            this.mediaStream = stream;
            this.audioChunks = [];
            this._whisperLang = lang;

            const recorder = new MediaRecorder(stream);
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

                    const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
                    const arrayBuf = await blob.arrayBuffer();
                    const AudioCtx = window.AudioContext || window.webkitAudioContext;
                    const ctx = new AudioCtx();
                    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
                    await ctx.close();

                    const pcm16k = await audioBufferTo16kMono(decoded);
                    const worker = this._ensureWorker();

                    await new Promise((resolve, reject) => {
                        this._pendingResolve = resolve;
                        this._pendingReject = reject;
                        worker.postMessage(
                            { type: 'transcribe', audio: pcm16k, lang: this._whisperLang },
                            [pcm16k.buffer]
                        );
                    });
                } catch (err) {
                    this.isTranscribing = false;
                    this.emit();
                    onError?.(err?.message || 'WHISPER_ERROR');
                }
            });

            recorder.start();
            this.activeEngine = 'whisper';
            this.isRecording = true;
            this.emit();
            return true;
        } catch (err) {
            this._releaseStream();
            if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
                onError?.('MIC_DENIED');
            } else {
                onError?.('MIC_ERROR');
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
