// js/dynamics.js
// Phase 5 Memory-Stimulation Engine (Proposals #1–#16 + 3s / 7s / 3&7 countdowns)
import { MEMORY_ITEMS_POOL } from './constants.js';

const ACTIVATION_HISTORY_KEY = 'neurolog_activation_last_v1';
const INTENTION_KEY = 'neurolog_pending_intention_v1';
const REVERSE_COUNTER_KEY = 'neurolog_evening_reverse_counter_v1';

// ---------- 1. Rotating Cognitive Activation (#10 + user countdown request) ----------
export const ACTIVATION_POOL = [
    {
        id: 'count_3',
        type: 'countdown',
        badge: { es: 'Conteo −3', en: 'Count −3' },
        title: { es: 'Cuenta regresiva de 3 en 3', en: 'Count backwards by 3s' },
        prompt: {
            es: 'Mentalmente, resta de 3 en 3 desde 100 hasta donde llegues en 30 segundos.',
            en: 'Mentally subtract 3 from 100 as far as you can in 30 seconds.'
        },
        example: '100 · 97 · 94 · 91 · 88...'
    },
    {
        id: 'count_7',
        type: 'countdown',
        badge: { es: 'Conteo −7', en: 'Count −7' },
        title: { es: 'Cuenta regresiva de 7 en 7', en: 'Count backwards by 7s' },
        prompt: {
            es: 'Mentalmente, resta de 7 en 7 desde 100 sin mirar notas. Mantén un ritmo constante.',
            en: 'Mentally subtract 7 from 100 without notes. Keep a steady rhythm.'
        },
        example: '100 · 93 · 86 · 79 · 72...'
    },
    {
        id: 'count_3_7',
        type: 'countdown',
        badge: { es: 'Conteo −3 y −7', en: 'Count −3 & −7' },
        title: { es: 'Conteo alternado: 3 y 7', en: 'Alternating countdown: 3 & 7' },
        prompt: {
            es: 'Alterna cada paso: primero resta 3, luego resta 7, luego 3 otra vez desde 100.',
            en: 'Alternate every step: subtract 3, then 7, then 3 again starting from 100.'
        },
        example: '100 (−3) 97 (−7) 90 (−3) 87 (−7) 80...'
    },
    {
        id: 'reverse_word',
        type: 'verbal',
        badge: { es: 'Inversión verbal', en: 'Reverse spelling' },
        title: { es: 'Deletrea al revés', en: 'Spell backwards' },
        prompt: {
            es: 'Visualiza la palabra «HORIZONTE» (y luego «MEMORIA») y deletréala mentalmente de atrás hacia adelante.',
            en: 'Picture the word "HORIZON" (then "MEMORY") and spell it mentally from back to front.'
        },
        example: 'E · T · N · O · Z · I · R · O · H'
    },
    {
        id: 'category_fluency',
        type: 'verbal',
        badge: { es: 'Fluidez verbal', en: 'Verbal fluency' },
        title: { es: '5 objetos por letra', en: '5 objects by letter' },
        prompt: {
            es: 'Nombra mentalmente 5 cosas que quepan en una mochila y empiecen con la letra «C» (o «M»).',
            en: 'Mentally name 5 things that fit inside a backpack starting with the letter "C" (or "M").'
        },
        example: 'C... · C... · C... · C... · C...'
    },
    {
        id: 'visual_scan',
        type: 'sensory',
        badge: { es: 'Ancla visual', en: 'Visual scan' },
        title: { es: 'Escaneo del entorno', en: 'Room color scan' },
        prompt: {
            es: 'Observa 4 colores distintos a tu alrededor, cierra los ojos y recuérdalos con su posición exacta.',
            en: 'Spot 4 distinct colors around you, close your eyes, and recall each color with its exact spot.'
        },
        example: '↖ · ↗ · ↙ · ↘'
    }
];

export const pickActivationChallenge = () => {
    let lastId = '';
    try {
        lastId = localStorage.getItem(ACTIVATION_HISTORY_KEY) || '';
    } catch {}

    // Prioritize cycling cleanly through the countdown modes frequently (50%+ chance)
    const countdownIds = ['count_3', 'count_7', 'count_3_7'];
    const lastIdx = ACTIVATION_POOL.findIndex((c) => c.id === lastId);
    let next;

    // Simple predictable-yet-varied rotation excluding the immediately previous exercise
    if (countdownIds.includes(lastId)) {
        const nextCountdownIdx = (countdownIds.indexOf(lastId) + 1) % countdownIds.length;
        // Every other time mix in a non-countdown challenge to keep it lively
        const useOther = Math.random() < 0.35;
        if (useOther) {
            const others = ACTIVATION_POOL.filter((c) => !countdownIds.includes(c.id));
            next = others[Math.floor(Math.random() * others.length)];
        } else {
            next = ACTIVATION_POOL.find((c) => c.id === countdownIds[nextCountdownIdx]);
        }
    } else if (lastIdx >= 0) {
        next = ACTIVATION_POOL.find((c) => c.id === countdownIds[Math.floor(Math.random() * countdownIds.length)]);
    } else {
        next = ACTIVATION_POOL[0];
    }

    try {
        localStorage.setItem(ACTIVATION_HISTORY_KEY, next.id);
    } catch {}
    return next;
};

// ---------- 2. Occasional Reverse Reconstruction (#1) ----------
export const shouldUseReverseMode = (mode, manualPref = 'auto') => {
    if (mode !== 'EVENING') return false;
    if (manualPref === 'always') return true;
    if (manualPref === 'never') return false;

    try {
        const count = parseInt(localStorage.getItem(REVERSE_COUNTER_KEY) || '0', 10) + 1;
        localStorage.setItem(REVERSE_COUNTER_KEY, String(count));
        // Every 3rd evening session runs in reverse chronological order
        return count % 3 === 0;
    } catch {
        return false;
    }
};

// ---------- 3. Sensory Micro-Anchors (#2) ----------
export const SENSORY_ANCHORS = [
    { id: 'scent', icon: 'wind', label: { es: 'Olor', en: 'Scent' }, hint: { es: 'Incluye un aroma o frescura del aire', en: 'Include one scent or air freshness' } },
    { id: 'sound', icon: 'ear', label: { es: 'Sonido', en: 'Sound' }, hint: { es: 'Menciona un sonido de fondo o voz', en: 'Mention one background sound or voice' } },
    { id: 'texture', icon: 'hand', label: { es: 'Textura', en: 'Texture' }, hint: { es: 'Describe una sensación al tacto o peso', en: 'Describe one touch sensation or weight' } },
    { id: 'temp', icon: 'thermometer', label: { es: 'Temperatura', en: 'Temperature' }, hint: { es: 'Nota el calor, frío o clima del instante', en: 'Note warmth, coolness, or weather' } },
    { id: 'color', icon: 'palette', label: { es: 'Color / Luz', en: 'Color / Light' }, hint: { es: 'Fíjate en una luz, sombra o color vivo', en: 'Notice one light, shadow, or vivid color' } }
];

export const pickSensoryAnchors = () => {
    const shuffled = [...SENSORY_ANCHORS].sort(() => Math.random() - 0.5);
    return shuffled;
};

// ---------- 4. Prospective Memory — Tomorrow's Intention (#3) ----------
export const loadPendingIntention = () => {
    try {
        const raw = localStorage.getItem(INTENTION_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
};

export const savePendingIntention = (text) => {
    const clean = String(text || '').trim();
    if (!clean) return null;
    const payload = { text: clean, createdAt: Date.now() };
    try {
        localStorage.setItem(INTENTION_KEY, JSON.stringify(payload));
    } catch {}
    return payload;
};

export const clearPendingIntention = () => {
    try {
        localStorage.removeItem(INTENTION_KEY);
    } catch {}
};

// ---------- 5. Episodic Specificity ("Profundiza") Prompts (#4) ----------
export const DEEPEN_PROMPTS = [
    { es: '¿Dónde exactamente estabas y qué había detrás de ti?', en: 'Where exactly were you, and what was behind you?' },
    { es: '¿Quién estaba cerca o qué voz escuchaste en ese segundo?', en: 'Who was nearby, or whose voice did you hear?' },
    { es: '¿Qué pensaste justo en ese instante antes de seguir?', en: 'What thought crossed your mind right before moving on?' },
    { es: '¿Qué detalle pequeño (color, objeto o gesto) casi olvidaste?', en: 'What tiny detail (color, object, or gesture) did you almost miss?' },
    { es: '¿Qué vino inmediatamente antes de esa escena?', en: 'What happened immediately before that scene?' }
];

// ---------- 6. Emotional Contrast / Mood Options (#6) ----------
export const MOOD_OPTIONS = [
    { id: 'calm', emoji: '😌', label: { es: 'Calma', en: 'Calm' } },
    { id: 'happy', emoji: '😊', label: { es: 'Alegre', en: 'Happy' } },
    { id: 'focused', emoji: '🎯', label: { es: 'Enfocado', en: 'Focused' } },
    { id: 'neutral', emoji: '😐', label: { es: 'Neutro', en: 'Neutral' } },
    { id: 'tired', emoji: '😴', label: { es: 'Cansado', en: 'Tired' } },
    { id: 'tense', emoji: '😬', label: { es: 'Tenso', en: 'Tense' } }
];

// ---------- 7 & 11 & 12. Adaptive Difficulty, Semantic Distractors, Chain Hint ----------
export const getAdaptiveConfig = (history = []) => {
    const recent = history
        .filter((h) => Number.isFinite(h.memoryScore))
        .slice(0, 3);

    if (recent.length < 3) {
        return { level: 1, itemCount: 5, encodingSeconds: 30 };
    }

    const avgRatio = recent.reduce((acc, h) => {
        const max = h.maxScore > 0 ? h.maxScore : 5;
        return acc + (h.memoryScore / max);
    }, 0) / recent.length;

    if (avgRatio >= 0.9) return { level: 3, itemCount: 7, encodingSeconds: 25 };
    if (avgRatio >= 0.75) return { level: 2, itemCount: 6, encodingSeconds: 28 };
    if (avgRatio < 0.45) return { level: 0, itemCount: 4, encodingSeconds: 35 };
    return { level: 1, itemCount: 5, encodingSeconds: 30 };
};

export const buildRetrievalGridItems = (targetItems = [], gridSize = 25) => {
    const targetIds = new Set(targetItems.map((i) => i.id));
    const targetGroups = new Set(targetItems.map((i) => i.group));

    // Semantic distractors from the SAME categories come first (Proposal #12)
    const sameGroupLures = MEMORY_ITEMS_POOL
        .filter((i) => !targetIds.has(i.id) && targetGroups.has(i.group))
        .sort(() => Math.random() - 0.5);
    const otherLures = MEMORY_ITEMS_POOL
        .filter((i) => !targetIds.has(i.id) && !targetGroups.has(i.group))
        .sort(() => Math.random() - 0.5);

    const needed = Math.max(0, gridSize - targetItems.length);
    const chosenLures = [...sameGroupLures, ...otherLures].slice(0, needed);
    return [...targetItems, ...chosenLures].sort(() => Math.random() - 0.5);
};

export const buildChainHint = (targetItems = [], lang = 'es') => {
    if (targetItems.length < 3) return '';
    const [a, b, c] = targetItems.map((i) => `${i.emoji} ${i.name[lang]}`);
    return lang === 'en'
        ? `Link them absurdly: imagine ${a} interacting with ${b}, right before meeting ${c}...`
        : `Enlázalos de forma absurda: imagina ${a} junto a ${b}, justo antes de chocar con ${c}...`;
};

const normalizeToken = (str) =>
    String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

export const evaluateFreeRecall = (rawText, targetItems = [], lang = 'es') => {
    const normalizedInput = normalizeToken(rawText);
    if (!normalizedInput) return { hits: 0, matchedIds: [] };

    const matchedIds = [];
    targetItems.forEach((item) => {
        const esName = normalizeToken(item.name.es);
        const enName = normalizeToken(item.name.en);
        const primary = lang === 'en' ? enName : esName;
        if (
            normalizedInput.includes(primary) ||
            normalizedInput.includes(esName) ||
            normalizedInput.includes(enName) ||
            normalizedInput.includes(item.emoji)
        ) {
            matchedIds.push(item.id);
        }
    });
    return { hits: matchedIds.length, matchedIds };
};

// ---------- 14. Offline Memory Richness Analyzer ----------
const CUE_WORDS = {
    time: [
        'ayer', 'hoy', 'manana', 'tarde', 'noche', 'mediodia', 'desayuno', 'almuerzo', 'cena', 'hora', 'minuto', 'despues', 'antes', 'luego', 'temprano',
        'yesterday', 'today', 'morning', 'afternoon', 'evening', 'night', 'noon', 'breakfast', 'lunch', 'dinner', 'hour', 'minute', 'after', 'before', 'later', 'early'
    ],
    place: [
        'casa', 'calle', 'cocina', 'cuarto', 'habitacion', 'oficina', 'trabajo', 'parque', 'mesa', 'puerta', 'ventana', 'tienda', 'plaza', 'esquina', 'pasillo', 'silla', 'cama',
        'home', 'house', 'street', 'kitchen', 'room', 'office', 'work', 'park', 'table', 'door', 'window', 'store', 'square', 'corner', 'hallway', 'chair', 'bed'
    ],
    emotion: [
        'feliz', 'alegre', 'calma', 'tranquil', 'cansad', 'tenso', 'estres', 'paz', 'risa', 'sonri', 'gratitud', 'agradec', 'triste', 'sorprend', 'nervio', 'gusto', 'miedo',
        'happy', 'calm', 'peace', 'tired', 'tense', 'stress', 'laugh', 'smile', 'grateful', 'sad', 'surpris', 'nervous', 'enjoy', 'glad', 'anxious', 'relief'
    ],
    sensory: [
        'olor', 'olia', 'aroma', 'sabor', 'sabia', 'dulce', 'salado', 'amargo', 'sonido', 'escuch', 'ruido', 'voz', 'luz', 'sombra', 'color', 'frio', 'calor', 'caliente', 'suave', 'duro', 'textura',
        'smell', 'scent', 'aroma', 'taste', 'flavor', 'sweet', 'salty', 'bitter', 'sound', 'heard', 'noise', 'voice', 'light', 'shadow', 'color', 'cold', 'warm', 'hot', 'soft', 'hard', 'texture'
    ]
};

export const analyzeMemoryRichness = (entry) => {
    const fields = ['morning', 'midMorning', 'afternoon', 'midAfternoon', 'spatial', 'anecdote'];
    const combined = fields.map((f) => String(entry[f] || '').trim()).filter(Boolean).join(' ');
    const words = combined ? combined.split(/\s+/).filter(Boolean).length : 0;
    const norm = normalizeToken(combined);

    const cues = {
        time: CUE_WORDS.time.some((w) => norm.includes(w)),
        place: CUE_WORDS.place.some((w) => norm.includes(w)),
        emotion: CUE_WORDS.emotion.some((w) => norm.includes(w)),
        sensory: CUE_WORDS.sensory.some((w) => norm.includes(w))
    };

    const cueCount = Object.values(cues).filter(Boolean).length;
    return { words, cues, cueCount };
};

// ---------- 5. Time Capsule (Spaced Repetition of Own Memories) ----------
export const findTimeCapsuleEntry = (history = []) => {
    if (!Array.isArray(history) || history.length === 0) return null;
    const now = Date.now();
    const DAY = 86400000;

    // Prefer entries with actual written answers first
    const written = history.filter((h) =>
        ['morning', 'midMorning', 'afternoon', 'midAfternoon', 'spatial', 'anecdote']
            .some((k) => h[k] && String(h[k]).trim().length > 0)
    );
    const pool = written.length ? written : history;

    const findNear = (targetDays, tolerance) =>
        pool.find((h) => {
            const ageDays = (now - h.timestamp) / DAY;
            return ageDays >= targetDays - tolerance && ageDays <= targetDays + tolerance;
        });

    const match30 = findNear(30, 3);
    if (match30) return { entry: match30, daysAgo: Math.round((now - match30.timestamp) / DAY) };

    const match7 = findNear(7, 2);
    if (match7) return { entry: match7, daysAgo: Math.round((now - match7.timestamp) / DAY) };

    const older = pool.find((h) => (now - h.timestamp) / DAY >= 1);
    if (older) return { entry: older, daysAgo: Math.max(1, Math.round((now - older.timestamp) / DAY)) };

    return null;
};

// ---------- 16. Weekly Guided Review ----------
export const computeWeeklyStats = (history = []) => {
    const DAY = 86400000;
    const now = Date.now();
    const thisWeek = history.filter((h) => now - h.timestamp <= 7 * DAY);
    const prevWeek = history.filter((h) => now - h.timestamp > 7 * DAY && now - h.timestamp <= 14 * DAY);

    const avgPct = (list) => {
        if (!list.length) return 0;
        const sum = list.reduce((acc, h) => {
            const max = h.maxScore > 0 ? h.maxScore : 5;
            return acc + Math.min(1, Math.max(0, (h.memoryScore || 0) / max));
        }, 0);
        return Math.round((sum / list.length) * 100);
    };

    const moodCounts = {};
    thisWeek.forEach((h) => {
        if (h.mood) moodCounts[h.mood] = (moodCounts[h.mood] || 0) + 1;
    });
    const topMood = Object.entries(moodCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

    const anecdotes = thisWeek
        .filter((h) => h.anecdote && String(h.anecdote).trim().length > 0)
        .map((h) => ({ id: h.id, date: h.date, text: h.anecdote, isFavorite: Boolean(h.isFavorite) }));

    return {
        total: thisWeek.length,
        morning: thisWeek.filter((h) => h.sessionType === 'MORNING').length,
        evening: thisWeek.filter((h) => h.sessionType === 'EVENING').length,
        app: thisWeek.filter((h) => h.format !== 'PAPER').length,
        paper: thisWeek.filter((h) => h.format === 'PAPER').length,
        avgScorePct: avgPct(thisWeek),
        prevAvgScorePct: prevWeek.length ? avgPct(prevWeek) : null,
        topMood,
        anecdotes
    };
};
