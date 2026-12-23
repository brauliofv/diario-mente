// js/whisperWorker.js
// Dedicated ES Module Web Worker for 100% local offline Whisper transcription

const MODEL_ID = 'onnx-community/whisper-tiny';
let transcriber = null;
let transformersModule = null;

const loadTransformers = async () => {
    if (!transformersModule) {
        transformersModule = await import('@huggingface/transformers');
        transformersModule.env.allowLocalModels = false;
        transformersModule.env.useBrowserCache = true;
    }
    return transformersModule;
};

const ensurePipeline = async () => {
    if (transcriber) return transcriber;
    const { pipeline } = await loadTransformers();

    const fileProgress = new Map();

    transcriber = await pipeline('automatic-speech-recognition', MODEL_ID, {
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
                    self.postMessage({ type: 'download_progress', percent, file: info.file });
                } else if (typeof info.progress === 'number') {
                    self.postMessage({ type: 'download_progress', percent: Math.min(99, Math.round(info.progress)), file: info.file });
                }
            }
        }
    });

    self.postMessage({ type: 'download_progress', percent: 100 });
    return transcriber;
};

self.addEventListener('message', async (event) => {
    const { type, audio, lang } = event.data || {};

    try {
        if (type === 'load') {
            await ensurePipeline();
            self.postMessage({ type: 'ready' });
            return;
        }

        if (type === 'transcribe') {
            const asr = await ensurePipeline();
            self.postMessage({ type: 'transcribing' });

            const result = await asr(audio, {
                language: lang === 'en' ? 'english' : 'spanish',
                task: 'transcribe',
                chunk_length_s: 30,
                stride_length_s: 5
            });

            const text = typeof result === 'string'
                ? result
                : (result?.text || '');

            self.postMessage({ type: 'result', text: text.trim() });
        }
    } catch (err) {
        self.postMessage({
            type: 'error',
            message: err?.message || 'Transcription failed'
        });
    }
});
