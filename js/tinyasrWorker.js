// js/tinyasrWorker.js
// Dedicated Web Worker running Telegram TinyASR (Apache 2.0) 100% locally in WebAssembly
// Includes Silero VAD (silero_vad.onnx.gz) and TinyPar (tinypar.tpar.gz) for automatic paragraph breaks.

const MODEL_CACHE_NAME = 'neurolog-tinyasr-v1';
const BEAM = 1; // Greedy full-context pass (faster in WASM, matches official web demo)

const WASM_LOCAL_BASE = '/tinyasr/';
const WASM_REMOTE_BASE = 'https://dkaraush.github.io/tinyasr/web/';

const MODEL_SOURCES = [
    'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/',
    'https://dkaraush.github.io/tinyasr/models/'
];

export const TINYASR_FILES = {
    vad: { file: 'silero_vad.onnx.gz', approxBytes: 1936861 },
    para: { file: 'tinypar.tpar.gz', approxBytes: 714848 },
    es: { file: 'en-es-it-pt.tzf.gz', approxBytes: 32201841, langCode: 'es' },
    en: { file: 'en-ru-uk.tzf.gz', approxBytes: 33400000, langCode: 'en' }
};

let x = null;
let MEM = null;
let vadBytes = null;
let paraBytes = null;
const loadedModels = {}; // langKey -> tinyasr_models pointer
let sessionPtr = 0;
let committedWords = [];
let openWords = [];
let tailWords = [];

const mem = () => new Uint8Array(MEM.buffer);

const readCStr = (p) => {
    if (!p) return '';
    const m = mem();
    let e = p;
    while (m[e]) e++;
    return new TextDecoder().decode(m.slice(p, e));
};

const putBytes = (bytes) => {
    const p = x.tinyasr_alloc(bytes.length);
    mem().set(bytes, p);
    return [p, bytes.length];
};

const putCStr = (str) => putBytes(new TextEncoder().encode(`${str}\0`));

const freeBuf = ([p, n]) => {
    if (p) x.tinyasr_dealloc(p, n);
};

const withPcm = (arr, fn) => {
    const p = x.tinyasr_alloc(arr.length * 4);
    new Float32Array(MEM.buffer, p, arr.length).set(arr);
    try {
        return fn(p);
    } finally {
        x.tinyasr_dealloc(p, arr.length * 4);
    }
};

export const wordsToText = (ws = []) => {
    let out = '';
    for (let i = 0; i < ws.length; i++) {
        const w = ws[i];
        if (!w || typeof w.text !== 'string') continue;
        if (w.text === '\n' || w.text === '\n\n') {
            out = out.trimEnd() + w.text;
            continue;
        }
        const needsSpace = out.length > 0 && !out.endsWith('\n') && !w.join;
        out += (needsSpace ? ' ' : '') + w.text;
    }
    return out;
};

const gunzipIfNeeded = async (buf) => {
    const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
    if (head[0] !== 0x1f || head[1] !== 0x8b) return new Uint8Array(buf);
    const out = await new Response(
        new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))
    ).arrayBuffer();
    return new Uint8Array(out);
};

const fetchWasmBinary = async (filename) => {
    for (const base of [WASM_LOCAL_BASE, WASM_REMOTE_BASE]) {
        try {
            const res = await fetch(`${base}${filename}`);
            if (res.ok) return await res.arrayBuffer();
        } catch {
            // Try next source
        }
    }
    throw new Error(`Could not fetch ${filename}`);
};

const ensureWasm = async () => {
    if (x) return x;
    let wasmBuf = null;
    try {
        const relaxed = await fetchWasmBinary('tinyasr-relaxed.wasm');
        if (WebAssembly.validate(relaxed)) wasmBuf = relaxed;
    } catch {
        // Fallback to standard SIMD128 build
    }
    if (!wasmBuf) {
        wasmBuf = await fetchWasmBinary('tinyasr.wasm');
    }
    const mod = new WebAssembly.Module(wasmBuf);
    const instance = new WebAssembly.Instance(mod, {
        env: { now: () => performance.now() / 1000 }
    });
    x = instance.exports;
    MEM = x.memory;
    return x;
};

const openCache = async () => {
    try {
        if (typeof caches !== 'undefined') return await caches.open(MODEL_CACHE_NAME);
    } catch {
        // Cache API unavailable
    }
    return null;
};

const fetchCachedModelBytes = async (fileKey, onProgress) => {
    const info = TINYASR_FILES[fileKey];
    if (!info) throw new Error(`Unknown model file: ${fileKey}`);
    const cacheKey = `https://neurolog.local/tinyasr/${info.file}`;
    const cache = await openCache();

    if (cache) {
        const cached = await cache.match(cacheKey);
        if (cached) {
            const raw = await cached.arrayBuffer();
            onProgress?.(raw.byteLength, raw.byteLength);
            return gunzipIfNeeded(raw);
        }
    }

    let lastErr = null;
    for (const base of MODEL_SOURCES) {
        try {
            const res = await fetch(`${base}${info.file}`);
            if (!res.ok) {
                lastErr = new Error(`${info.file}: HTTP ${res.status}`);
                continue;
            }
            const total = Number(res.headers.get('content-length')) || info.approxBytes;
            const reader = res.body?.getReader();
            let rawBuf;

            if (reader) {
                const chunks = [];
                let loaded = 0;
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    chunks.push(value);
                    loaded += value.byteLength;
                    onProgress?.(loaded, total);
                }
                rawBuf = await new Blob(chunks).arrayBuffer();
            } else {
                rawBuf = await res.arrayBuffer();
                onProgress?.(rawBuf.byteLength, total);
            }

            if (cache) {
                try {
                    await cache.put(
                        cacheKey,
                        new Response(rawBuf.slice(0), {
                            headers: { 'Content-Type': 'application/gzip' }
                        })
                    );
                } catch {
                    // Quota or storage error — still usable for current session
                }
            }

            return gunzipIfNeeded(rawBuf);
        } catch (err) {
            lastErr = err;
        }
    }

    throw lastErr || new Error(`Failed to download ${info.file}`);
};

const ensureModelLoaded = async (langKey, reportDownloadProgress = false) => {
    const key = langKey === 'en' ? 'en' : 'es';
    await ensureWasm();

    const vadTotal = TINYASR_FILES.vad.approxBytes;
    const paraTotal = TINYASR_FILES.para.approxBytes;
    const langTotal = TINYASR_FILES[key].approxBytes;
    const grandTotal = vadTotal + paraTotal + langTotal;

    const doneByKey = { vad: 0, para: 0, lang: 0 };
    const emitProgress = () => {
        if (!reportDownloadProgress) return;
        const sum = doneByKey.vad + doneByKey.para + doneByKey.lang;
        const pct = Math.min(99, Math.max(1, Math.round((sum / grandTotal) * 100)));
        self.postMessage({ type: 'download_progress', langKey: key, percent: pct });
    };

    if (!vadBytes) {
        vadBytes = await fetchCachedModelBytes('vad', (loaded, total) => {
            doneByKey.vad = Math.min(vadTotal, (loaded / Math.max(1, total)) * vadTotal);
            emitProgress();
        });
    } else {
        doneByKey.vad = vadTotal;
    }

    if (!paraBytes) {
        try {
            paraBytes = await fetchCachedModelBytes('para', (loaded, total) => {
                doneByKey.para = Math.min(paraTotal, (loaded / Math.max(1, total)) * paraTotal);
                emitProgress();
            });
        } catch (err) {
            // Optional paragraph splitter: keep going even if it fails
            console.warn('tinypar optional load failed:', err);
            paraBytes = null;
            doneByKey.para = paraTotal;
        }
    } else {
        doneByKey.para = paraTotal;
    }

    if (loadedModels[key]) {
        if (reportDownloadProgress) {
            self.postMessage({ type: 'download_progress', langKey: key, percent: 100 });
        }
        return loadedModels[key];
    }

    const modelBytes = await fetchCachedModelBytes(key, (loaded, total) => {
        doneByKey.lang = Math.min(langTotal, (loaded / Math.max(1, total)) * langTotal);
        emitProgress();
    });

    const mBuf = putBytes(modelBytes);
    const vBuf = putBytes(vadBytes);
    const errPtr = x.tinyasr_alloc(256);
    mem()[errPtr] = 0;

    const modelPtr = x.tinyasr_load(mBuf[0], mBuf[1], vBuf[0], vBuf[1], errPtr, 256);
    freeBuf(mBuf);
    freeBuf(vBuf);
    const errMsg = readCStr(errPtr);
    x.tinyasr_dealloc(errPtr, 256);

    if (!modelPtr) {
        throw new Error(errMsg || `Could not load TinyASR model (${key})`);
    }

    if (paraBytes) {
        const pBuf = putBytes(paraBytes);
        const pErr = x.tinyasr_alloc(256);
        mem()[pErr] = 0;
        x.tinyasr_set_para(modelPtr, pBuf[0], pBuf[1], pErr, 256);
        freeBuf(pBuf);
        x.tinyasr_dealloc(pErr, 256);
    }

    loadedModels[key] = modelPtr;
    if (reportDownloadProgress) {
        self.postMessage({ type: 'download_progress', langKey: key, percent: 100 });
    }
    return modelPtr;
};

const emitTranscriptState = (isFinal = false) => {
    const committed = wordsToText(committedWords);
    const open = wordsToText(openWords);
    const tail = wordsToText(tailWords);
    const interim = [open, tail].filter(Boolean).join(' ').trim();
    self.postMessage({
        type: 'events',
        committed,
        interim,
        isFinal
    });
};

const applyEvents = (rawEvents) => {
    if (!Array.isArray(rawEvents)) return;
    for (const e of rawEvents) {
        if (e.type === 'commit') {
            committedWords.push(...(e.words || []));
            openWords = [];
            tailWords = [];
        } else if (e.type === 'replace') {
            committedWords = [...(e.words || [])];
            openWords = [];
            tailWords = [];
        } else if (e.type === 'partial') {
            openWords = e.open || [];
            tailWords = e.tail || [];
        }
    }
    emitTranscriptState(false);
};

const closeSession = (emitFinal = false) => {
    if (!sessionPtr) {
        if (emitFinal) {
            self.postMessage({ type: 'stopped', text: wordsToText(committedWords) });
        }
        return;
    }
    try {
        const raw = readCStr(x.tinyasr_session_finish(sessionPtr));
        if (raw) {
            const evs = JSON.parse(raw);
            applyEvents(evs);
        }
    } catch (err) {
        console.warn('tinyasr finish warning:', err);
    } finally {
        try { x.tinyasr_session_free(sessionPtr); } catch {}
        sessionPtr = 0;
    }
    if (emitFinal) {
        const finalText = wordsToText(committedWords);
        emitTranscriptState(true);
        self.postMessage({ type: 'stopped', text: finalText });
    }
};

if (typeof self !== 'undefined' && typeof self.addEventListener === 'function') {
    self.addEventListener('message', async (event) => {
        const m = event.data || {};
        try {
            if (m.type === 'load') {
                await ensureModelLoaded(m.langKey, true);
                self.postMessage({ type: 'ready', langKey: m.langKey });
                return;
            }

            if (m.type === 'start') {
                closeSession(false);
                committedWords = [];
                openWords = [];
                tailWords = [];

                const langKey = m.langKey === 'en' ? 'en' : 'es';
                const modelPtr = await ensureModelLoaded(langKey, false);
                const langCode = TINYASR_FILES[langKey].langCode;
                const lBuf = putCStr(langCode);
                const errPtr = x.tinyasr_alloc(512);
                mem()[errPtr] = 0;

                sessionPtr = x.tinyasr_session_new(modelPtr, lBuf[0], x.tinyasr_clock(), BEAM, 0, errPtr, 512);
                freeBuf(lBuf);
                const errMsg = readCStr(errPtr);
                x.tinyasr_dealloc(errPtr, 512);

                if (!sessionPtr) {
                    throw new Error(errMsg || 'Could not start TinyASR session');
                }
                self.postMessage({ type: 'started', langKey });
                return;
            }

            if (m.type === 'audio') {
                if (!sessionPtr || !m.x) return;
                const raw = readCStr(withPcm(m.x, (p) => x.tinyasr_session_push(sessionPtr, p, m.x.length)));
                if (raw) applyEvents(JSON.parse(raw));
                return;
            }

            if (m.type === 'stop') {
                closeSession(true);
                return;
            }

            if (m.type === 'cancel') {
                if (sessionPtr) {
                    try { x.tinyasr_session_free(sessionPtr); } catch {}
                    sessionPtr = 0;
                }
                committedWords = [];
                openWords = [];
                tailWords = [];
            }
        } catch (err) {
            self.postMessage({
                type: 'error',
                message: err?.message || 'TinyASR error'
            });
        }
    });
}
