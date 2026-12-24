// js/store.js
import { AppStep, MEMORY_ITEMS_POOL, REVERSE_SESSION_STEPS, SESSION_STEPS } from './constants.js';
import { pickSessionQuestions } from './questions.js';
import { getText } from './i18n.js';
import {
    analyzeMemoryRichness,
    buildRetrievalGridItems,
    clearPendingIntention,
    getAdaptiveConfig,
    loadPendingIntention,
    pickActivationChallenge,
    pickSensoryAnchors,
    savePendingIntention,
    shouldUseReverseMode
} from './dynamics.js';

const STORAGE_KEY = 'neurolog_sessions_v2';
const LANG_KEY = 'neurolog_lang';
const ONBOARDING_KEY = 'neurolog_onboarding_done';
const FORMAT_KEY = 'neurolog_preferred_format';
const THEME_KEY = 'theme';

const generateId = () =>
    (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : Date.now().toString(36) + Math.random().toString(36).slice(2);

const getDayKey = (timestamp) => {
    const d = new Date(timestamp);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

export const calculateStreak = (history) => {
    if (!Array.isArray(history) || history.length === 0) return 0;
    const uniqueDays = new Set(history.map((h) => getDayKey(h.timestamp)));
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let cursor = new Date(today);
    if (!uniqueDays.has(getDayKey(cursor.getTime()))) {
        cursor.setDate(cursor.getDate() - 1);
        if (!uniqueDays.has(getDayKey(cursor.getTime()))) return 0;
    }

    let streak = 0;
    while (uniqueDays.has(getDayKey(cursor.getTime()))) {
        streak++;
        cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
};

export const store = {
    state: {
        currentStep: AppStep.WELCOME,
        sessionMode: 'EVENING', // 'MORNING' | 'EVENING'
        sessionFormat: 'APP', // 'APP' | 'PAPER'
        language: 'es',
        hasChosenLanguage: false,
        onboardingSeen: false,
        onboardingIndex: 0,
        onboardingPaused: false,
        isDarkMode: false,
        isPaused: false,
        isSyncing: false,
        timer: 0,
        timerInterval: null,

        // Unified session blueprint (same questions for APP and PAPER)
        sessionQuestions: {},
        isReverseSession: false,
        activationChallenge: null,
        adaptiveConfig: { level: 1, itemCount: 5, encodingSeconds: 30 },
        sensoryAnchors: {},
        deepenPromptIdx: -1,

        // Retrieval sub-phases: 'free' -> 'grid' -> 'order'
        retrievalPhase: 'free',
        retrievalItems: [],
        orderQuestion: null,

        // Prospective memory (tomorrow's intention)
        pendingIntention: null,

        // Calendar
        calendarDate: new Date(),
        selectedFilterDate: null,

        // Current session entry
        currentEntry: {
            id: null,
            timestamp: 0,
            date: '',
            sessionType: 'EVENING',
            format: 'APP',
            morning: '',
            midMorning: '',
            afternoon: '',
            midAfternoon: '',
            spatial: '',
            anecdote: '',
            promptsUsed: {},
            promptTexts: {},
            isReverse: false,
            activationId: '',
            mood: '',
            freeRecallText: '',
            freeRecallHits: 0,
            orderCorrect: null,
            prospectiveCheck: '',
            prospectiveIntention: '',
            richness: null,
            isFavorite: false,
            memoryScore: 0,
            maxScore: 5,
            feedback: '',
            tipTitle: '',
            tipDesc: '',
            synced: false
        },

        targetItems: [],
        selectedItems: [],
        history: []
    },

    listeners: [],

    init() {
        try {
            const savedHistory = localStorage.getItem(STORAGE_KEY);
            if (savedHistory) {
                const parsed = JSON.parse(savedHistory);
                this.state.history = Array.isArray(parsed) ? parsed : [];
            }
        } catch (e) {
            console.error('Error cargando historial:', e);
            this.state.history = [];
        }

        try {
            const savedLang = localStorage.getItem(LANG_KEY);
            if (savedLang === 'es' || savedLang === 'en') {
                this.state.language = savedLang;
                this.state.hasChosenLanguage = true;
            }
            this.state.onboardingSeen = localStorage.getItem(ONBOARDING_KEY) === '1';

            const savedFormat = localStorage.getItem(FORMAT_KEY);
            if (savedFormat === 'APP' || savedFormat === 'PAPER') {
                this.state.sessionFormat = savedFormat;
            }
        } catch {
            // Ignore storage errors
        }

        this.state.pendingIntention = loadPendingIntention();
        document.documentElement.lang = this.state.language;

        const savedTheme = localStorage.getItem(THEME_KEY);
        if (savedTheme === 'dark') {
            this.state.isDarkMode = true;
        }
        this.applyThemeDOM();

        if (!this.state.hasChosenLanguage) {
            this.state.currentStep = AppStep.LANG_SELECT;
        } else if (!this.state.onboardingSeen) {
            this.state.currentStep = AppStep.ONBOARDING;
        } else {
            this.state.currentStep = AppStep.WELCOME;
        }
    },

    getActiveSteps() {
        return this.state.isReverseSession ? REVERSE_SESSION_STEPS : SESSION_STEPS;
    },

    subscribe(fn) {
        this.listeners.push(fn);
    },

    notify() {
        this.listeners.forEach((fn) => fn(this.state));
    },

    setState(partial) {
        this.state = { ...this.state, ...partial };
        this.notify();
    },

    setStep(step) {
        this.state.deepenPromptIdx = -1;
        this.state.currentStep = step;
        this.notify();
    },

    clearTimer() {
        if (this.state.timerInterval) {
            clearInterval(this.state.timerInterval);
            this.state.timerInterval = null;
        }
    },

    applyThemeDOM() {
        const dark = this.state.isDarkMode;
        const bgHex = dark ? '#0c0a09' : '#E7E5E4';
        const html = document.documentElement;
        html.classList.toggle('dark', dark);
        html.style.colorScheme = dark ? 'dark' : 'light';
        html.style.backgroundColor = bgHex;
        document.body.classList.toggle('dark', dark);
        document.body.classList.toggle('bg-[#E7E5E4]', !dark);
        document.body.classList.toggle('bg-stone-950', dark);
        document.body.classList.toggle('text-stone-800', !dark);
        document.body.classList.toggle('text-stone-200', dark);

        const metaScheme = document.getElementById('meta-color-scheme');
        if (metaScheme) metaScheme.setAttribute('content', dark ? 'dark' : 'light');

        // Replace theme-color node so Android Chrome immediately refreshes top & bottom system bars
        const oldMeta = document.getElementById('meta-theme-color');
        if (oldMeta) {
            const newMeta = document.createElement('meta');
            newMeta.id = 'meta-theme-color';
            newMeta.name = 'theme-color';
            newMeta.content = bgHex;
            oldMeta.replaceWith(newMeta);
        }
    },

    toggleTheme() {
        document.documentElement.classList.add('theme-transition');
        this.state.isDarkMode = !this.state.isDarkMode;
        this.applyThemeDOM();
        try {
            localStorage.setItem(THEME_KEY, this.state.isDarkMode ? 'dark' : 'light');
        } catch {}
        this.notify();
        setTimeout(() => {
            document.documentElement.classList.remove('theme-transition');
        }, 320);
    },

    setLanguage(lang, goNext = false) {
        const normalized = lang === 'en' ? 'en' : 'es';
        this.state.language = normalized;
        this.state.hasChosenLanguage = true;
        document.documentElement.lang = normalized;
        try {
            localStorage.setItem(LANG_KEY, normalized);
        } catch {}

        if (goNext) {
            if (!this.state.onboardingSeen) {
                this.state.onboardingIndex = 0;
                this.state.onboardingPaused = false;
                this.state.currentStep = AppStep.ONBOARDING;
            } else {
                this.state.currentStep = AppStep.WELCOME;
            }
        }
        this.notify();
    },

    setSessionFormat(format) {
        const normalized = format === 'PAPER' ? 'PAPER' : 'APP';
        this.state.sessionFormat = normalized;
        try {
            localStorage.setItem(FORMAT_KEY, normalized);
        } catch {}
        this.notify();
    },

    completeOnboarding() {
        this.state.onboardingSeen = true;
        this.state.onboardingIndex = 0;
        this.state.onboardingPaused = false;
        try {
            localStorage.setItem(ONBOARDING_KEY, '1');
        } catch {}
        this.setStep(AppStep.WELCOME);
    },

    openOnboarding() {
        this.clearTimer();
        this.state.onboardingIndex = 0;
        this.state.onboardingPaused = false;
        this.setStep(AppStep.ONBOARDING);
    },

    setOnboardingIndex(idx) {
        const total = getText(this.state.language).onboardingSlides.length;
        const clamped = Math.max(0, Math.min(total - 1, idx));
        if (this.state.onboardingIndex !== clamped) {
            this.state.onboardingIndex = clamped;
            this.notify();
        }
    },

    createSessionPlan(mode, format) {
        const isReverse = shouldUseReverseMode(mode);
        const steps = isReverse ? REVERSE_SESSION_STEPS : SESSION_STEPS;
        const categories = steps.filter((s) => s.field).map((s) => s.field);
        const sessionQuestions = pickSessionQuestions(mode, categories);

        // Adaptive difficulty based on last 3 sessions (#11)
        const adaptiveConfig = getAdaptiveConfig(this.state.history);
        const targetItems = [...MEMORY_ITEMS_POOL]
            .sort(() => Math.random() - 0.5)
            .slice(0, adaptiveConfig.itemCount);

        // Semantic distractors in the retrieval grid (#12)
        const retrievalItems = buildRetrievalGridItems(targetItems, Math.max(25, adaptiveConfig.itemCount * 4));

        // Order / position bonus question (#8)
        const askFirst = Math.random() < 0.5;
        const correctItem = askFirst ? targetItems[0] : targetItems[targetItems.length - 1];
        const orderQuestion = {
            type: askFirst ? 'first' : 'last',
            correctId: correctItem.id,
            correctItem,
            options: [...targetItems].sort(() => Math.random() - 0.5),
            answered: null
        };

        // Rotating sensory micro-anchors (#2)
        const anchorPool = pickSensoryAnchors();
        const sensoryAnchors = {};
        categories.forEach((cat, i) => {
            sensoryAnchors[cat] = anchorPool[i % anchorPool.length];
        });

        // Rotating cognitive activation warm-up (#10 + 3s / 7s / 3&7)
        const activationChallenge = pickActivationChallenge();

        const t = getText(this.state.language);
        const now = Date.now();

        return {
            isReverse,
            activationChallenge,
            adaptiveConfig,
            sensoryAnchors,
            sessionQuestions,
            targetItems,
            retrievalItems,
            orderQuestion,
            entry: {
                id: generateId(),
                timestamp: now,
                sessionType: mode,
                format,
                date: new Date(now).toLocaleDateString(t.locale, {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric'
                }),
                morning: '',
                midMorning: '',
                afternoon: '',
                midAfternoon: '',
                spatial: '',
                anecdote: '',
                promptsUsed: Object.fromEntries(
                    Object.entries(sessionQuestions).map(([cat, q]) => [cat, q.id])
                ),
                promptTexts: Object.fromEntries(
                    Object.entries(sessionQuestions).map(([cat, q]) => [cat, { es: q.text.es, en: q.text.en }])
                ),
                isReverse,
                activationId: activationChallenge.id,
                mood: '',
                freeRecallText: '',
                freeRecallHits: 0,
                orderCorrect: null,
                prospectiveCheck: '',
                prospectiveIntention: '',
                richness: null,
                isFavorite: false,
                memoryScore: 0,
                maxScore: adaptiveConfig.itemCount,
                feedback: '',
                tipTitle: '',
                tipDesc: '',
                synced: false
            }
        };
    },

    startSession(mode, formatOverride = null) {
        this.clearTimer();
        const format = formatOverride || this.state.sessionFormat;
        this.state.sessionMode = mode;
        this.state.sessionFormat = format;
        this.state.isPaused = false;
        this.state.deepenPromptIdx = -1;
        this.state.retrievalPhase = 'free';
        this.state.pendingIntention = loadPendingIntention();

        const plan = this.createSessionPlan(mode, format);
        this.state.isReverseSession = plan.isReverse;
        this.state.activationChallenge = plan.activationChallenge;
        this.state.adaptiveConfig = plan.adaptiveConfig;
        this.state.sensoryAnchors = plan.sensoryAnchors;
        this.state.sessionQuestions = plan.sessionQuestions;
        this.state.targetItems = plan.targetItems;
        this.state.retrievalItems = plan.retrievalItems;
        this.state.orderQuestion = plan.orderQuestion;
        this.state.selectedItems = [];
        this.state.currentEntry = plan.entry;

        // Smooth automatic theme matching session mode
        const shouldBeDark = mode === 'EVENING';
        if (this.state.isDarkMode !== shouldBeDark) {
            document.documentElement.classList.add('theme-transition');
            this.state.isDarkMode = shouldBeDark;
            this.applyThemeDOM();
            try {
                localStorage.setItem(THEME_KEY, shouldBeDark ? 'dark' : 'light');
            } catch {}
            setTimeout(() => {
                document.documentElement.classList.remove('theme-transition');
            }, 320);
        }

        this.setStep(AppStep.COGNITIVE_ACTIVATION);
    },

    setActivationChallenge(challenge) {
        this.state.activationChallenge = challenge;
        this.state.currentEntry.activationId = challenge.id;
        this.notify();
    },

    recordProspectiveCheck(val) {
        this.state.currentEntry.prospectiveCheck = val;
        clearPendingIntention();
        this.state.pendingIntention = null;
        this.notify();
    },

    saveTomorrowIntention(text) {
        const saved = savePendingIntention(text);
        if (!saved) return null;
        this.state.pendingIntention = saved;
        this.state.currentEntry.prospectiveIntention = saved.text;
        // Also persist into the saved history entry matching currentEntry.id
        const idx = this.state.history.findIndex((h) => h.id === this.state.currentEntry.id);
        if (idx !== -1) {
            this.state.history[idx].prospectiveIntention = saved.text;
            this.persist();
        }
        this.notify();
        return saved;
    },

    toggleFavorite(entryId) {
        const target = this.state.history.find((h) => h.id === entryId);
        if (!target) return;
        target.isFavorite = !target.isFavorite;
        this.persist();
        this.notify();
    },

    // Calendar logic
    prevMonth() {
        const d = this.state.calendarDate;
        this.state.calendarDate = new Date(d.getFullYear(), d.getMonth() - 1, 1);
        this.notify();
    },

    nextMonth() {
        const d = this.state.calendarDate;
        this.state.calendarDate = new Date(d.getFullYear(), d.getMonth() + 1, 1);
        this.notify();
    },

    selectDate(dateStr) {
        this.state.selectedFilterDate = this.state.selectedFilterDate === dateStr ? null : dateStr;
        this.notify();
    },

    saveSession(feedback, score, maxScore, tipTitle = '', tipDesc = '') {
        this.state.currentEntry.feedback = feedback;
        this.state.currentEntry.memoryScore = score;
        this.state.currentEntry.maxScore = maxScore;
        this.state.currentEntry.tipTitle = tipTitle;
        this.state.currentEntry.tipDesc = tipDesc;
        this.state.currentEntry.richness =
            this.state.currentEntry.format === 'APP'
                ? analyzeMemoryRichness(this.state.currentEntry)
                : null;
        this.state.history.unshift({ ...this.state.currentEntry });
        this.persist();
    },

    updateHistory(newHistory) {
        this.state.history = newHistory;
        this.persist();
        this.notify();
    },

    persist() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state.history));
        } catch (e) {
            console.error('Error guardando historial:', e);
        }
    }
};
