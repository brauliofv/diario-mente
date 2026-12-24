// js/whisperWorker.js
// Dedicated ES Module Web Worker for upgraded local offline Whisper transcription
// Supports Whisper Base (~77 MB, fast) and Whisper Small (~250 MB, high Spanish/English accuracy)

export const WHISPER_MODELS = {
    base: 'onnx-community/whisper-base',
    small: 'onnx-community/whisper-small'
};

let transcriber = null;
let loadedModelKey = null;
let transformersModule = null;

// Known phantom phrases Whisper invents on quiet/noisy segments
const HALLUCINATION_PATTERNS = [
    /^subt[ií]tulos?\s+(realizados|creados|hechos)\s+por.*$/i,
    /^traducci[oó]n\s+(y\s+subtitulaci[oó]n\s+)?por.*$/i,
    /^gracias\s+por\s+(ver|escuchar)(\s+el\s+v[ií]deo|\s+este\s+v[ií]deo)?\.?!?$/i,
    /^suscr[ií]bete(\s+al\s+canal)?\.?!?$/i,
    /^amara\.org$/i,
    /^thank\s+you(\s+very\s+much)?\s+for\s+watching\.?!?$/i,
    /^thanks\s+for\s+watching\.?!?$/i,
    /^please\s+subscribe.*$/i,
    /^www\.\S+$/i,
    /^\.+$/
];

const collapseRepetitions = (text) => {
    // Collapse repeated identical words (3+ consecutive times), Unicode-safe for Spanish accents
    let cleaned = text.replace(/(?<!\p{L})([\p{L}\d']+)(?:\s+\1){2,}(?!\p{L})/giu, '$1');

    // Collapse repeated identical short phrases/sentences separated by punctuation or spaces
    const segments = cleaned
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);

    const deduped = [];
    for (const seg of segments) {
        const norm = seg.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
        const prev = deduped[deduped.length - 1];
        const prevNorm = prev ? prev.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim() : '';
        if (!norm || norm === prevNorm) continue;
        deduped.push(seg);
    }

    return deduped.join(' ').trim();
};

export const cleanWhisperText = (rawText) => {
    if (!rawText) return '';
    // Strip bracketed/parenthesized sound markers like [Música], [Applause], (risas)
    let text = String(rawText)
        .replace(/\[[^\]]{1,40}\]/g, ' ')
        .replace(/\((?:m[uú]sica|music|aplausos|applause|risas|laughter|silence|silencio)\)/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    if (!text) return '';

    text = collapseRepetitions(text);
    if (!text) return '';

    for (const pattern of HALLUCINATION_PATTERNS) {
        if (pattern.test(text)) return '';
    }

    return text;
};

const loadTransformers = async () => {
    if (!transformersModule) {
        transformersModule = await import('@huggingface/transformers');
        transformersModule.env.allowLocalModels = false;
        transformersModule.env.useBrowserCache = true;
    }
    return transformersModule;
};

const ensurePipeline = async (modelKey = 'small') => {
    const safeKey = WHISPER_MODELS[modelKey] ? modelKey : 'small';
    if (transcriber && loadedModelKey === safeKey) return transcriber;

    if (transcriber && typeof transcriber.dispose === 'function') {
        try {
            await transcriber.dispose();
        } catch {
            // Ignore disposal issues
        }
        transcriber = null;
        loadedModelKey = null;
    }

    const { pipeline } = await loadTransformers();
    const modelId = WHISPER_MODELS[safeKey];
    const fileProgress = new Map();

    transcriber = await pipeline('automatic-speech-recognition', modelId, {
        dtype: 'q8',
        device: 'wasm',
        progress_callback: (info) => {
            if (!info) return;
            if (info.status === 'progress' && info.file) {
                const loaded = Number(info.loaded) || 0;
                const total = Number(info.total) || 0;
                if (total > 0) {
                    fileProgress.set(info.file, { loaded, total });
                    let sumLoaded = 0;
                    let sumTotal = 0;
                    fileProgress.forEach((v) => {
                        sumLoaded += v.loaded;
                        sumTotal += v.total;
                    });
                    const percent = Math.min(99, Math.round((sumLoaded / sumTotal) * 100));
                    self.postMessage({ type: 'download_progress', percent, file: info.file, modelKey: safeKey });
                } else if (typeof info.progress === 'number') {
                    self.postMessage({ type: 'download_progress', percent: Math.min(99, Math.round(info.progress)), file: info.file, modelKey: safeKey });
                }
            }
        }
    });

    loadedModelKey = safeKey;
    self.postMessage({ type: 'download_progress', percent: 100, modelKey: safeKey });
    return transcriber;
};

if (typeof self !== 'undefined' && typeof self.addEventListener === 'function') {
    self.addEventListener('message', async (event) => {
        const { type, audio, lang, modelKey } = event.data || {};

        try {
            if (type === 'load') {
                await ensurePipeline(modelKey);
                self.postMessage({ type: 'ready', modelKey: loadedModelKey });
                return;
            }

            if (type === 'transcribe') {
                const asr = await ensurePipeline(modelKey);
                self.postMessage({ type: 'transcribing' });

                const durationSec = audio.length / 16000;
                const options = {
                    language: lang === 'en' ? 'english' : 'spanish',
                    task: 'transcribe',
                    return_timestamps: false,
                    temperature: 0,
                    no_repeat_ngram_size: 3,
                    repetition_penalty: 1.1
                };

                // Only enable sliding chunks on longer clips to prevent seam hallucinations
                if (durationSec > 28) {
                    options.chunk_length_s = 30;
                    options.stride_length_s = 5;
                }

                const result = await asr(audio, options);
                const rawText = typeof result === 'string'
                    ? result
                    : (result?.text || '');

                const cleaned = cleanWhisperText(rawText);
                self.postMessage({ type: 'result', text: cleaned });
            }
        } catch (err) {
            self.postMessage({
                type: 'error',
                message: err?.message || 'Transcription failed'
            });
        }
    });
}
