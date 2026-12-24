// js/render.js
import { AppStep, PROGRESS_MAP, SESSION_STEPS } from './constants.js';
import { getText } from './i18n.js';
import { QUESTION_BANK } from './questions.js';
import { calculateStreak, store } from './store.js';
import {
    buildChainHint,
    computeWeeklyStats,
    DEEPEN_PROMPTS,
    findTimeCapsuleEntry,
    MOOD_OPTIONS
} from './dynamics.js';

const getClasses = (isDark) => ({
    card: isDark
        ? 'bg-stone-900 border-stone-800 text-stone-100'
        : 'bg-white border-stone-200/90 text-stone-800',
    surface: isDark
        ? 'bg-stone-950 border-stone-800 text-stone-200'
        : 'bg-[#FAF9F6] border-stone-200 text-stone-800',
    textMain: isDark ? 'text-stone-100' : 'text-stone-800',
    textSub: isDark ? 'text-stone-400' : 'text-stone-600',
    textMuted: isDark ? 'text-stone-500' : 'text-stone-500',
    btnPrimary: isDark
        ? 'bg-stone-100 hover:bg-white text-stone-900'
        : 'bg-stone-800 hover:bg-stone-700 text-[#FAF9F6]',
    btnSecondary: isDark
        ? 'bg-stone-900 border-stone-700 text-stone-200 hover:bg-stone-800'
        : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50',
    iconBtn: isDark
        ? 'bg-stone-900/90 border-stone-800 text-stone-300 hover:bg-stone-800'
        : 'bg-white/90 border-stone-200 text-stone-600 hover:bg-white',
    border: isDark ? 'border-stone-800' : 'border-stone-200'
});

const escapeHtml = (str = '') =>
    String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

const getLevelLabel = (count, t) => {
    if (count < 5) return t.levels.novice;
    if (count < 15) return t.levels.apprentice;
    if (count < 30) return t.levels.architect;
    return t.levels.master;
};

const isSessionStep = (step) => SESSION_STEPS.some((s) => s.step === step);

const getPromptById = (id, mode, category) => {
    const pool = QUESTION_BANK[mode === 'MORNING' ? 'MORNING' : 'EVENING'] || [];
    return pool.find((q) => q.id === id) || pool.find((q) => q.category === category);
};

const statusBadge = (state, t) => {
    const isOnline = navigator.onLine;
    const hasPending = state.history.some((e) => !e.synced);

    let dot = 'bg-emerald-500';
    let label = t.statusOnline;
    if (!isOnline) {
        dot = 'bg-stone-400';
        label = t.statusOffline;
    } else if (state.isSyncing) {
        dot = 'bg-blue-500 animate-pulse';
        label = t.statusSyncing;
    } else if (hasPending) {
        dot = 'bg-amber-500';
        label = t.statusPending;
    }

    return `
        <div id="status-indicator" class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-[11px] font-semibold ${state.isDarkMode ? 'bg-stone-900/90 border-stone-800 text-stone-300' : 'bg-white/90 border-stone-200 text-stone-600'}">
            <span class="w-2 h-2 rounded-full ${dot}"></span>
            <span class="hidden sm:inline">${label}</span>
        </div>`;
};

const topBar = (state) => {
    const c = getClasses(state.isDarkMode);
    const t = getText(state.language);
    const step = state.currentStep;

    if (step === AppStep.LANG_SELECT || step === AppStep.ONBOARDING) {
        return `
        <header class="shrink-0 flex items-center justify-end gap-2 pb-2">
            <button onclick="window.app.toggleTheme()" aria-label="Theme"
                class="p-2 rounded-full border shadow-sm active:scale-95 transition-transform ${c.iconBtn}">
                <i data-lucide="${state.isDarkMode ? 'sun' : 'moon'}" class="w-4 h-4"></i>
            </button>
        </header>`;
    }

    const showBack = isSessionStep(step) || step === AppStep.HISTORY;

    return `
    <header class="shrink-0 flex items-center justify-between gap-2 pb-2 sm:pb-3">
        <div class="flex items-center gap-2 min-w-0">
            ${showBack ? `
                <button onclick="window.app.requestBack()" aria-label="${t.backBtn}"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-xs font-semibold shadow-sm active:scale-95 transition-transform ${c.iconBtn}">
                    <i data-lucide="arrow-left" class="w-4 h-4"></i>
                    <span class="hidden sm:inline">${t.backBtn}</span>
                </button>
            ` : statusBadge(state, t)}
        </div>

        <div class="flex items-center gap-1.5">
            <button onclick="window.app.openOnboarding()" title="${t.menuGuide}" aria-label="${t.menuGuide}"
                class="p-2 rounded-full border shadow-sm active:scale-95 transition-transform ${c.iconBtn}">
                <i data-lucide="help-circle" class="w-4 h-4"></i>
            </button>
            <button onclick="window.app.toggleLanguage()" title="ES / EN" aria-label="ES / EN"
                class="px-2.5 py-1.5 rounded-full border text-[11px] font-bold tracking-wide shadow-sm active:scale-95 transition-transform ${c.iconBtn}">
                ${state.language === 'es' ? 'ES' : 'EN'}
            </button>
            <button onclick="window.app.toggleTheme()" aria-label="Theme"
                class="p-2 rounded-full border shadow-sm active:scale-95 transition-transform ${c.iconBtn}">
                <i data-lucide="${state.isDarkMode ? 'sun' : 'moon'}" class="w-4 h-4"></i>
            </button>
            <button onclick="window.app.openMenu()" aria-label="${t.menuTitle}"
                class="p-2 rounded-full border shadow-sm active:scale-95 transition-transform ${c.iconBtn}">
                <i data-lucide="more-vertical" class="w-4 h-4"></i>
            </button>
        </div>
    </header>`;
};

const progressBar = (state) => {
    const t = getText(state.language);
    const activeSteps = store.getActiveSteps();
    const idx = activeSteps.findIndex((s) => s.step === state.currentStep);
    const stepNum = idx >= 0 ? idx + 1 : 1;
    const percent = Math.round((stepNum / activeSteps.length) * 100) || (PROGRESS_MAP[state.currentStep] || 0);
    const isDark = state.isDarkMode;

    return `
    <div class="shrink-0 mb-2.5">
        <div class="flex justify-between items-center gap-2 text-[11px] font-semibold uppercase tracking-wider mb-1.5 ${isDark ? 'text-stone-400' : 'text-stone-500'}">
            <div class="flex items-center gap-1.5 min-w-0">
                <span>${t.stepCounter(stepNum, activeSteps.length)}</span>
                ${state.isReverseSession ? `
                    <span class="normal-case tracking-normal inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${isDark ? 'bg-amber-900/35 text-amber-300' : 'bg-amber-100 text-amber-800'}">
                        <i data-lucide="undo-2" class="w-2.5 h-2.5"></i>${t.reverseBadge}
                    </span>` : ''}
            </div>
            <span class="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${state.sessionFormat === 'PAPER' ? (isDark ? 'bg-emerald-900/40 text-emerald-300' : 'bg-emerald-100 text-emerald-800') : (isDark ? 'bg-sky-900/40 text-sky-300' : 'bg-sky-100 text-sky-800')}">
                <i data-lucide="${state.sessionFormat === 'PAPER' ? 'pen-tool' : 'smartphone'}" class="w-3 h-3"></i>
                ${state.sessionFormat === 'PAPER' ? t.formatPaper : t.formatApp}
            </span>
        </div>
        <div class="h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-stone-800' : 'bg-stone-300/80'}">
            <div class="h-full rounded-full transition-all duration-500 ease-out ${state.sessionMode === 'MORNING' ? 'bg-amber-500' : 'bg-indigo-500'}" style="width: ${percent}%"></div>
        </div>
    </div>`;
};

const onboardingIllustration = (slideId, isDark) => {
    const cardBg = isDark ? 'bg-stone-950 border-stone-800' : 'bg-[#FAF9F6] border-stone-200';
    if (slideId === 'morning') {
        return `
        <div class="w-40 h-40 mx-auto rounded-3xl border flex items-center justify-center relative overflow-hidden ${cardBg}">
            <div class="absolute inset-x-0 bottom-0 h-12 ${isDark ? 'bg-amber-950/30 border-t border-amber-900/30' : 'bg-amber-100/70 border-t border-amber-200/80'}"></div>
            <div class="relative anim-sun flex items-center justify-center">
                <div class="w-20 h-20 rounded-full border-2 border-dashed border-amber-400/50 anim-spin-slow"></div>
                <div class="w-12 h-12 rounded-full bg-amber-400 shadow-lg shadow-amber-400/40 absolute"></div>
            </div>
        </div>`;
    }
    if (slideId === 'evening') {
        return `
        <div class="w-40 h-40 mx-auto rounded-3xl border flex items-center justify-center relative overflow-hidden ${isDark ? 'bg-indigo-950/40 border-indigo-900/50' : 'bg-indigo-950 border-indigo-900'}">
            <span class="w-1.5 h-1.5 rounded-full bg-amber-200 absolute top-7 left-9 anim-twinkle"></span>
            <span class="w-1 h-1 rounded-full bg-white absolute top-10 right-8 anim-twinkle" style="animation-delay: 0.6s"></span>
            <span class="w-1.5 h-1.5 rounded-full bg-indigo-200 absolute bottom-9 left-11 anim-twinkle" style="animation-delay: 1.1s"></span>
            <div class="w-16 h-16 rounded-full bg-indigo-200 shadow-lg shadow-indigo-300/30 relative anim-moon">
                <div class="w-12 h-12 rounded-full bg-indigo-950 absolute -top-1 -right-1"></div>
            </div>
        </div>`;
    }
    if (slideId === 'format') {
        return `
        <div class="w-40 h-40 mx-auto rounded-3xl border flex flex-col items-center justify-center gap-2 relative overflow-hidden ${cardBg}">
            <div class="w-20 h-24 rounded-xl border-2 p-2.5 flex flex-col justify-center gap-2.5 relative ${isDark ? 'bg-stone-900 border-stone-700' : 'bg-white border-stone-300 shadow-sm'}">
                <div class="h-1.5 rounded-full bg-amber-500/75 anim-line"></div>
                <div class="h-1.5 rounded-full bg-sky-500/75 anim-line" style="animation-delay: 0.3s"></div>
                <div class="h-1.5 rounded-full bg-emerald-500/75 w-4/5 anim-line" style="animation-delay: 0.6s"></div>
                <div class="h-1.5 rounded-full bg-stone-400/70 w-3/5 anim-line" style="animation-delay: 0.9s"></div>
                <div class="absolute -right-2 -top-2 w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-lg anim-pen">
                    <i data-lucide="pen-tool" class="w-4 h-4"></i>
                </div>
            </div>
        </div>`;
    }
    if (slideId === 'dictation') {
        return `
        <div class="w-40 h-40 mx-auto rounded-3xl border flex items-center justify-center relative overflow-hidden ${cardBg}">
            <span class="w-24 h-24 rounded-full border-2 border-rose-400/40 absolute anim-pulse-ring"></span>
            <span class="w-16 h-16 rounded-full border-2 border-rose-400/60 absolute anim-pulse-ring" style="animation-delay: 0.7s"></span>
            <div class="w-14 h-14 rounded-full bg-rose-600 text-white shadow-lg shadow-rose-500/30 flex items-center justify-center relative z-10 anim-float">
                <i data-lucide="mic" class="w-6 h-6"></i>
            </div>
            <span class="absolute top-6 left-7 text-xs font-serif font-bold text-amber-500 anim-twinkle">¿?</span>
            <span class="absolute top-7 right-7 text-xs font-serif font-bold text-sky-500 anim-twinkle" style="animation-delay: 0.5s">.,</span>
            <div class="absolute bottom-4 right-5 w-7 h-7 rounded-full bg-emerald-600 text-white shadow-md flex items-center justify-center anim-float" style="animation-delay: 0.4s">
                <i data-lucide="download" class="w-3.5 h-3.5"></i>
            </div>
        </div>`;
    }
    if (slideId === 'backup') {
        return `
        <div class="w-40 h-40 mx-auto rounded-3xl border flex items-center justify-center relative overflow-hidden ${cardBg}">
            <div class="flex items-center justify-center gap-2.5">
                <div class="w-14 h-20 rounded-xl border-2 p-2 flex flex-col justify-between shadow-sm anim-doc-left ${isDark ? 'bg-stone-900 border-amber-500/60' : 'bg-white border-amber-400'}">
                    <span class="text-[9px] font-bold tracking-wider text-amber-500">{ }</span>
                    <div class="space-y-1">
                        <div class="h-1 rounded-full bg-amber-500/70 w-full"></div>
                        <div class="h-1 rounded-full bg-stone-400/60 w-3/4"></div>
                    </div>
                    <span class="text-[10px] font-bold ${isDark ? 'text-stone-200' : 'text-stone-700'}">JSON</span>
                </div>
                <div class="w-14 h-20 rounded-xl border-2 p-2 flex flex-col justify-between shadow-sm anim-doc-right ${isDark ? 'bg-stone-900 border-emerald-500/60' : 'bg-white border-emerald-400'}">
                    <i data-lucide="file-text" class="w-3.5 h-3.5 text-emerald-500"></i>
                    <div class="space-y-1">
                        <div class="h-1 rounded-full bg-emerald-500/70 w-full"></div>
                        <div class="h-1 rounded-full bg-stone-400/60 w-4/5"></div>
                    </div>
                    <span class="text-[10px] font-bold ${isDark ? 'text-stone-200' : 'text-stone-700'}">.MD</span>
                </div>
            </div>
        </div>`;
    }
    if (slideId === 'lock') {
        return `
        <div class="w-40 h-40 mx-auto rounded-3xl border flex items-center justify-center relative overflow-hidden ${cardBg}">
            <span class="w-28 h-28 rounded-full border-2 border-teal-400/35 absolute anim-pulse-ring"></span>
            <div class="w-16 h-16 rounded-2xl bg-teal-600 text-white shadow-lg shadow-teal-500/30 flex items-center justify-center relative z-10 anim-float">
                <i data-lucide="shield-check" class="w-8 h-8"></i>
            </div>
            <div class="absolute bottom-4 right-5 w-8 h-8 rounded-full border flex items-center justify-center anim-float ${isDark ? 'bg-stone-900 border-teal-500/50 text-teal-300' : 'bg-white border-teal-300 text-teal-700 shadow-sm'}" style="animation-delay: 0.5s">
                <i data-lucide="fingerprint" class="w-4 h-4"></i>
            </div>
            <div class="absolute top-4 left-5 flex gap-1">
                <span class="w-2 h-2 rounded-full bg-teal-500 anim-twinkle"></span>
                <span class="w-2 h-2 rounded-full bg-teal-500 anim-twinkle" style="animation-delay: 0.3s"></span>
                <span class="w-2 h-2 rounded-full bg-teal-500 anim-twinkle" style="animation-delay: 0.6s"></span>
                <span class="w-2 h-2 rounded-full bg-teal-500 anim-twinkle" style="animation-delay: 0.9s"></span>
            </div>
        </div>`;
    }
    const demos = ['🚲', '🔑', '🎸', '⏰', '🍎'];
    return `
    <div class="w-40 h-40 mx-auto rounded-3xl border flex items-center justify-center p-4 ${cardBg}">
        <div class="grid grid-cols-3 gap-2">
            ${demos.map((emoji, i) => `
                <div class="w-9 h-9 rounded-xl border flex items-center justify-center text-lg anim-memory-pop ${isDark ? 'bg-stone-900 border-stone-700' : 'bg-white border-stone-200 shadow-sm'}" style="animation-delay: ${i * 0.25}s">
                    ${emoji}
                </div>
            `).join('')}
            <div class="w-9 h-9 rounded-xl border border-dashed flex items-center justify-center text-xs font-bold ${isDark ? 'border-amber-500/50 text-amber-400' : 'border-amber-500 text-amber-600'}">
                5/5
            </div>
        </div>
    </div>`;
};

const calendar = (history, currentDate, selectedDateStr, isDark, t) => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDay = new Date(year, month, 1).getDay();
    const monthName = currentDate.toLocaleDateString(t.locale, { month: 'long', year: 'numeric' });

    const sessionsByDay = {};
    history.forEach((h) => {
        const d = new Date(h.timestamp);
        const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
        if (!sessionsByDay[key]) sessionsByDay[key] = [];
        sessionsByDay[key].push(h);
    });

    let daysHtml = '';
    for (let i = 0; i < firstDay; i++) daysHtml += '<div></div>';
    for (let d = 1; d <= daysInMonth; d++) {
        const key = `${year}-${month}-${d}`;
        const sessions = sessionsByDay[key] || [];
        const hasMorning = sessions.some((s) => s.sessionType === 'MORNING');
        const hasEvening = sessions.some((s) => s.sessionType === 'EVENING');
        const hasPaper = sessions.some((s) => s.format === 'PAPER');
        const isSelected = selectedDateStr === key;
        const btnClass = isSelected
            ? (isDark ? 'bg-stone-100 text-stone-900 shadow-sm scale-[1.03]' : 'bg-stone-800 text-white shadow-sm scale-[1.03]')
            : (isDark ? 'bg-stone-900 text-stone-300 hover:bg-stone-800' : 'bg-white text-stone-700 hover:bg-stone-50');
        daysHtml += `
        <button onclick="window.app.handleDateSelect('${key}')"
            class="h-10 sm:h-11 rounded-lg border ${isDark ? 'border-stone-800' : 'border-stone-100'} flex flex-col items-center justify-center transition-all ${btnClass}">
            <span class="text-xs font-semibold leading-none">${d}</span>
            <div class="flex gap-1 mt-1 h-1.5">
                ${hasMorning ? '<span class="w-1.5 h-1.5 rounded-full bg-amber-400"></span>' : ''}
                ${hasEvening ? `<span class="w-1.5 h-1.5 rounded-full ${isDark ? 'bg-indigo-400' : 'bg-indigo-500'}"></span>` : ''}
                ${hasPaper ? '<span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>' : ''}
            </div>
        </button>`;
    }

    return `
    <div class="p-3 sm:p-4 rounded-2xl border mb-3.5 ${isDark ? 'bg-stone-900 border-stone-800' : 'bg-[#FAF9F6] border-stone-200'}">
        <div class="flex justify-between items-center mb-2.5">
            <button onclick="window.app.calendarNav(-1)" class="p-1.5 rounded-full hover:bg-black/10"><i data-lucide="chevron-left" class="w-4 h-4"></i></button>
            <h3 class="text-sm sm:text-base font-bold capitalize ${isDark ? 'text-stone-100' : 'text-stone-800'}">${monthName}</h3>
            <button onclick="window.app.calendarNav(1)" class="p-1.5 rounded-full hover:bg-black/10"><i data-lucide="chevron-right" class="w-4 h-4"></i></button>
        </div>
        <div class="grid grid-cols-7 gap-1 text-center text-[10px] font-bold opacity-50 mb-1.5">
            ${t.weekdays.map((wd) => `<div>${wd}</div>`).join('')}
        </div>
        <div class="grid grid-cols-7 gap-1">${daysHtml}</div>
        <div class="flex justify-center gap-4 mt-2.5 text-[10px] opacity-70">
            <span class="inline-flex items-center gap-1"><span class="w-1.5 h-1.5 rounded-full bg-amber-400"></span>${t.morningTitle}</span>
            <span class="inline-flex items-center gap-1"><span class="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>${t.eveningTitle}</span>
            <span class="inline-flex items-center gap-1"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>${t.formatPaper}</span>
        </div>
    </div>`;
};

const historyCard = (entry, isDark, t) => {
    const c = getClasses(isDark);
    const isMorning = entry.sessionType === 'MORNING';
    const isPaper = entry.format === 'PAPER';
    const icon = isMorning ? 'sun' : 'moon';
    const typeColor = isMorning ? 'text-amber-500 bg-amber-500/15' : 'text-indigo-500 bg-indigo-500/15';
    const maxScore = entry.maxScore > 0 ? entry.maxScore : 5;
    const moodObj = entry.mood ? MOOD_OPTIONS.find((m) => m.id === entry.mood) : null;

    const sections = [
        { key: 'morning', label: t.sectionLabels.morning, val: entry.morning, icon: 'sun' },
        { key: 'midMorning', label: t.sectionLabels.midMorning, val: entry.midMorning, icon: 'coffee' },
        { key: 'afternoon', label: t.sectionLabels.afternoon, val: entry.afternoon, icon: 'utensils' },
        { key: 'midAfternoon', label: t.sectionLabels.midAfternoon, val: entry.midAfternoon, icon: 'cloud-sun' },
        { key: 'spatial', label: t.sectionLabels.spatial, val: entry.spatial, icon: 'map-pin' },
        { key: 'anecdote', label: t.sectionLabels.anecdote, val: entry.anecdote, icon: 'sparkles' }
    ].filter((s) => s.val && String(s.val).trim().length > 0);

    const sectionsHtml = sections.length
        ? `<div class="grid sm:grid-cols-2 gap-3">${sections.map((s) => {
            const promptId = entry.promptsUsed && entry.promptsUsed[s.key];
            const embeddedText = entry.promptTexts && entry.promptTexts[s.key]
                ? (entry.promptTexts[s.key][t.langCode] || entry.promptTexts[s.key].es || entry.promptTexts[s.key].en)
                : '';
            const promptObj = !embeddedText && promptId ? getPromptById(promptId, entry.sessionType, s.key) : null;
            const questionLabel = embeddedText || (promptObj ? promptObj.text[t.langCode] : '');
            return `
            <div class="break-words min-w-0">
                <h4 class="text-[10px] font-bold uppercase tracking-wider opacity-60 mb-0.5 flex items-center gap-1">
                    <i data-lucide="${s.icon}" class="w-3 h-3 shrink-0"></i> ${s.label}
                </h4>
                ${questionLabel ? `<p class="text-[11px] opacity-55 mb-1 break-words">${escapeHtml(questionLabel)}</p>` : ''}
                <p class="text-sm border-l-2 pl-2.5 italic whitespace-pre-wrap break-words ${isDark ? 'border-stone-700 text-stone-300' : 'border-stone-300 text-stone-700'}">${escapeHtml(s.val)}</p>
            </div>`;
        }).join('')}</div>`
        : (isPaper
            ? `<div class="flex items-center gap-2 text-sm opacity-75 ${c.textSub}"><i data-lucide="pen-tool" class="w-4 h-4 text-emerald-500"></i> ${t.paperSessionLabel}</div>`
            : '');

    return `
    <div class="rounded-xl border shadow-sm overflow-hidden ${c.card}">
        <div class="px-3.5 py-2.5 border-b flex justify-between items-center gap-2 ${isDark ? 'bg-stone-950/80 border-stone-800' : 'bg-stone-100/80 border-stone-200'}">
            <div class="flex items-center gap-2.5 min-w-0">
                <div class="p-1.5 rounded-full shrink-0 ${typeColor}"><i data-lucide="${icon}" class="w-3.5 h-3.5"></i></div>
                <div class="min-w-0">
                    <div class="font-semibold text-xs sm:text-sm truncate ${c.textMain}">${escapeHtml(entry.date || '')}</div>
                    <div class="text-[11px] opacity-60 flex items-center flex-wrap gap-1.5">
                        <span>${new Date(entry.timestamp).toLocaleTimeString(t.locale, { hour: '2-digit', minute: '2-digit' })}</span>
                        <span>•</span>
                        <span>${isPaper ? t.completedPaperBadge : t.completedAppBadge}</span>
                        ${entry.isReverse ? `<span>• ↩</span>` : ''}
                        ${moodObj ? `<span title="${moodObj.label[t.langCode]}">${moodObj.emoji}</span>` : ''}
                    </div>
                </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
                <button onclick="window.app.toggleFavoriteEntry('${entry.id}')" title="Highlight"
                    class="p-1 rounded-full hover:bg-black/10 ${entry.isFavorite ? 'text-amber-500' : 'opacity-35 hover:opacity-80'}">
                    <i data-lucide="star" class="w-3.5 h-3.5 ${entry.isFavorite ? 'fill-amber-400' : ''}"></i>
                </button>
                ${!entry.synced
                    ? `<i data-lucide="cloud-off" class="w-3.5 h-3.5 text-amber-500" title="${t.unsynced}"></i>`
                    : `<i data-lucide="check" class="w-3.5 h-3.5 text-emerald-500 opacity-70" title="${t.synced}"></i>`}
                <span class="text-[11px] font-bold border px-2 py-0.5 rounded-full ${c.border}">${entry.memoryScore}/${maxScore}</span>
            </div>
        </div>
        <div class="p-3.5 space-y-3">
            ${sectionsHtml}
            ${entry.feedback ? `
                <div class="p-2.5 rounded-lg text-xs flex gap-2 ${isDark ? 'bg-amber-900/20 text-amber-200' : 'bg-amber-50 text-stone-700'}">
                    <i data-lucide="brain" class="w-4 h-4 shrink-0 mt-0.5"></i>
                    <div class="break-words min-w-0">${escapeHtml(entry.feedback)}</div>
                </div>` : ''}
        </div>
    </div>`;
};

export const Render = {
    shell: (state) => {
        let body = '';
        const step = state.currentStep;

        if (step === AppStep.LANG_SELECT) body = Render.langSelect(state);
        else if (step === AppStep.ONBOARDING) body = Render.onboarding(state);
        else if (step === AppStep.WELCOME) body = Render.welcome(state);
        else if (step === AppStep.COGNITIVE_ACTIVATION) body = Render.activation(state);
        else if (step === AppStep.MEMORY_ENCODING) body = Render.encoding(state);
        else if (step === AppStep.MEMORY_RETRIEVAL) body = Render.retrieval(state);
        else if (step === AppStep.HISTORY) body = Render.history(state);
        else if (step === AppStep.ANALYSIS) body = Render.analysis(state);
        else if (step === AppStep.COMPLETED) body = Render.completed(state);
        else body = Render.stepForm(state);

        return `
            ${topBar(state)}
            <main class="flex-1 min-h-0 flex flex-col overflow-hidden">
                ${body}
            </main>
        `;
    },

    langSelect: (state) => {
        const c = getClasses(state.isDarkMode);
        const t = getText(state.language);
        return `
        <div class="flex-1 min-h-0 flex flex-col items-center justify-center text-center fade-in px-2">
            <div class="p-4 rounded-3xl mb-5 border shadow-inner ${state.isDarkMode ? 'bg-stone-900 border-stone-800' : 'bg-[#FAF9F6] border-white'}">
                <i data-lucide="brain" class="w-12 h-12 ${state.isDarkMode ? 'text-amber-400' : 'text-stone-700'}"></i>
            </div>
            <h1 class="text-4xl sm:text-5xl font-bold font-serif mb-1.5 ${c.textMain}">NeuroLog</h1>
            <p class="text-sm mb-8 ${c.textSub}">${t.chooseLangTitle} · ${t.chooseLangSub}</p>

            <div class="grid grid-cols-2 gap-3 w-full max-w-xs">
                <button onclick="window.app.chooseLanguage('es')"
                    class="py-4 px-4 rounded-2xl border-2 font-bold text-base flex flex-col items-center gap-1.5 shadow-sm hover:border-amber-400 active:scale-95 transition-all ${c.card}">
                    <span class="text-2xl">🇪🇸</span>
                    <span>Español</span>
                </button>
                <button onclick="window.app.chooseLanguage('en')"
                    class="py-4 px-4 rounded-2xl border-2 font-bold text-base flex flex-col items-center gap-1.5 shadow-sm hover:border-indigo-400 active:scale-95 transition-all ${c.card}">
                    <span class="text-2xl">🇬🇧</span>
                    <span>English</span>
                </button>
            </div>
        </div>`;
    },

    onboarding: (state) => {
        const c = getClasses(state.isDarkMode);
        const t = getText(state.language);
        const idx = state.onboardingIndex;
        const slide = t.onboardingSlides[idx] || t.onboardingSlides[0];
        const isLast = idx === t.onboardingSlides.length - 1;

        const trackBg = state.isDarkMode ? 'bg-stone-800' : 'bg-stone-300/80';
        const fillBg = slide.id === 'morning'
            ? 'bg-amber-500'
            : slide.id === 'evening'
                ? 'bg-indigo-500'
                : slide.id === 'format' || slide.id === 'backup'
                    ? 'bg-emerald-500'
                    : slide.id === 'dictation'
                        ? 'bg-rose-500'
                        : slide.id === 'lock'
                            ? 'bg-teal-500'
                            : 'bg-sky-500';
        const badgeTone = slide.id === 'morning'
            ? (state.isDarkMode ? 'bg-amber-900/35 text-amber-300' : 'bg-amber-100 text-amber-800')
            : slide.id === 'evening'
                ? (state.isDarkMode ? 'bg-indigo-900/35 text-indigo-300' : 'bg-indigo-100 text-indigo-800')
                : slide.id === 'format' || slide.id === 'backup'
                    ? (state.isDarkMode ? 'bg-emerald-900/35 text-emerald-300' : 'bg-emerald-100 text-emerald-800')
                    : slide.id === 'dictation'
                        ? (state.isDarkMode ? 'bg-rose-900/35 text-rose-300' : 'bg-rose-100 text-rose-800')
                        : slide.id === 'lock'
                            ? (state.isDarkMode ? 'bg-teal-900/35 text-teal-300' : 'bg-teal-100 text-teal-800')
                            : (state.isDarkMode ? 'bg-sky-900/35 text-sky-300' : 'bg-sky-100 text-sky-800');

        return `
        <div class="flex-1 min-h-0 flex flex-col justify-between fade-in px-1.5 sm:px-3 py-1">
            <div class="shrink-0 space-y-2.5">
                <div class="grid gap-1.5" style="grid-template-columns: repeat(${t.onboardingSlides.length}, minmax(0, 1fr))">
                    ${t.onboardingSlides.map((_, i) => {
                        const isDone = i < idx;
                        const isActive = i === idx;
                        return `
                        <button onclick="window.app.goOnboardingSlide(${i})" aria-label="Slide ${i + 1}"
                            class="h-1.5 rounded-full overflow-hidden ${trackBg}">
                            <div ${isActive ? 'id="onboarding-active-bar"' : ''}
                                class="h-full rounded-full ${isDone ? `${fillBg} w-full` : isActive ? `${fillBg} w-full story-bar-fill ${state.onboardingPaused ? 'story-bar-paused' : ''}` : 'w-0'}">
                            </div>
                        </button>`;
                    }).join('')}
                </div>

                <div class="flex items-center justify-between gap-2 px-0.5">
                    <span class="text-[11px] font-bold uppercase tracking-wider truncate min-w-0 ${c.textMuted}">${t.onboardingTitle}</span>
                    <div class="flex items-center gap-1 shrink-0">
                        <button id="onboarding-pause-btn" onclick="window.app.toggleOnboardingPause()"
                            aria-label="${state.onboardingPaused ? t.resumeTitle : t.pauseTitle}"
                            title="${state.onboardingPaused ? t.resumeTitle : t.pauseTitle}"
                            class="p-1.5 rounded-full hover:bg-black/10 ${c.textSub}">
                            <i data-lucide="${state.onboardingPaused ? 'play' : 'pause'}" class="w-3.5 h-3.5"></i>
                        </button>
                        <button onclick="window.app.finishOnboarding()"
                            class="text-xs font-semibold px-2.5 py-1 rounded-full hover:bg-black/10 whitespace-nowrap ${c.textSub}">
                            ${t.onboardingSkip}
                        </button>
                    </div>
                </div>
            </div>

            <div class="flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-center text-center px-2 py-2 gap-4">
                ${onboardingIllustration(slide.id, state.isDarkMode)}
                <div class="max-w-sm mx-auto w-full min-w-0">
                    <span class="inline-block text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full mb-2.5 ${badgeTone}">
                        ${slide.badge}
                    </span>
                    <h2 class="text-2xl sm:text-3xl font-bold font-serif mb-2 leading-tight break-words ${c.textMain}">${slide.title}</h2>
                    <p class="text-sm sm:text-base leading-relaxed break-words ${c.textSub}">${slide.desc}</p>
                    ${slide.id === 'lock' ? `
                        <button onclick="window.app.openLockModal()"
                            class="mt-3.5 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-bold transition-colors ${state.isDarkMode ? 'border-teal-700 bg-teal-950/40 text-teal-300 hover:bg-teal-900/40' : 'border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100'}">
                            <i data-lucide="shield-check" class="w-3.5 h-3.5"></i>
                            ${t.lockOnboardingCta}
                        </button>
                    ` : ''}
                </div>
            </div>

            <div class="shrink-0 pt-2">
                <div class="flex gap-2.5">
                    ${idx > 0 ? `
                        <button onclick="window.app.goOnboardingSlide(${idx - 1})"
                            class="px-4 py-3 rounded-xl border font-semibold text-sm active:scale-95 transition-transform whitespace-nowrap ${c.btnSecondary}">
                            ${t.onboardingPrev}
                        </button>
                    ` : ''}
                    <button onclick="${isLast ? 'window.app.finishOnboarding()' : `window.app.goOnboardingSlide(${idx + 1})`}"
                        class="flex-1 py-3 rounded-xl font-bold text-sm shadow-sm active:scale-95 transition-transform flex items-center justify-center gap-1.5 min-w-0 ${c.btnPrimary}">
                        <span class="truncate">${isLast ? t.onboardingDone : t.onboardingNext}</span>
                        <i data-lucide="${isLast ? 'check' : 'arrow-right'}" class="w-4 h-4 shrink-0"></i>
                    </button>
                </div>
            </div>
        </div>`;
    },

    welcome: (state) => {
        const c = getClasses(state.isDarkMode);
        const t = getText(state.language);
        const count = state.history.length;
        const streak = calculateStreak(state.history);
        const level = getLevelLabel(count, t);
        const isPaper = state.sessionFormat === 'PAPER';
        const hasCapsule = Boolean(findTimeCapsuleEntry(state.history));

        return `
        <div class="flex-1 min-h-0 flex flex-col justify-between fade-in py-1 sm:py-2">
            <div class="text-center pt-1 sm:pt-2">
                <div class="p-3 sm:p-4 rounded-2xl inline-flex items-center justify-center mb-2 border shadow-inner ${state.isDarkMode ? 'bg-stone-900 border-stone-800' : 'bg-[#FAF9F6] border-white'}">
                    <i data-lucide="brain" class="w-9 h-9 sm:w-11 sm:h-11 ${state.isDarkMode ? 'text-stone-300' : 'text-stone-700'}"></i>
                </div>
                <h1 class="text-3xl sm:text-5xl font-bold font-serif leading-tight ${c.textMain}">${t.appName}</h1>
                <p class="text-xs sm:text-sm mt-1 ${c.textSub}">${t.appSubtitle}</p>

                <div class="flex flex-wrap justify-center gap-1.5 mt-2.5">
                    <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${state.isDarkMode ? 'border-stone-700 text-stone-300' : 'border-stone-300 text-stone-600'}">
                        ${level}
                    </span>
                    <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${state.isDarkMode ? 'bg-amber-900/30 border-amber-800 text-amber-200' : 'bg-amber-100 border-amber-200 text-amber-800'}">
                        ${t.sessionsCount(count)}
                    </span>
                    ${streak > 0 ? `
                    <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1 ${state.isDarkMode ? 'bg-emerald-900/30 border-emerald-800 text-emerald-200' : 'bg-emerald-100 border-emerald-200 text-emerald-800'}">
                        <i data-lucide="flame" class="w-3 h-3"></i>${t.streakCount(streak)}
                    </span>` : ''}
                </div>
            </div>

            <div class="space-y-2.5 my-auto py-2">
                <div class="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                    <button onclick="window.app.startSession('MORNING')"
                        class="group border-2 p-3.5 sm:p-5 rounded-2xl text-center shadow-sm hover:shadow-md hover:border-amber-400 active:scale-[0.98] transition-all flex flex-col items-center justify-center min-h-[112px] sm:min-h-[128px] min-w-0 ${c.card}">
                        <div class="w-10 h-10 rounded-xl flex items-center justify-center bg-amber-500/15 text-amber-500 mb-2">
                            <i data-lucide="sun" class="w-5 h-5"></i>
                        </div>
                        <div class="min-w-0 w-full">
                            <div class="font-bold text-base sm:text-lg leading-tight break-words">${t.morningTitle}</div>
                            <p class="text-[11px] sm:text-xs mt-1 leading-snug break-words ${c.textSub}">${t.morningSub}</p>
                        </div>
                    </button>

                    <button onclick="window.app.startSession('EVENING')"
                        class="group border-2 p-3.5 sm:p-5 rounded-2xl text-center shadow-sm hover:shadow-md hover:border-indigo-400 active:scale-[0.98] transition-all flex flex-col items-center justify-center min-h-[112px] sm:min-h-[128px] min-w-0 ${c.card}">
                        <div class="w-10 h-10 rounded-xl flex items-center justify-center bg-indigo-500/15 text-indigo-500 mb-2">
                            <i data-lucide="moon" class="w-5 h-5"></i>
                        </div>
                        <div class="min-w-0 w-full">
                            <div class="font-bold text-base sm:text-lg leading-tight break-words">${t.eveningTitle}</div>
                            <p class="text-[11px] sm:text-xs mt-1 leading-snug break-words ${c.textSub}">${t.eveningSub}</p>
                        </div>
                    </button>
                </div>

                <!-- Unified App / Paper selector with distinct semantic colors -->
                <div class="rounded-2xl border p-2.5 sm:p-3 ${c.surface}">
                    <div class="flex items-center justify-between gap-2 mb-2 px-1">
                        <span class="text-[11px] font-semibold uppercase tracking-wider ${c.textMuted}">${t.formatLabel}</span>
                    </div>
                    <div class="grid grid-cols-2 gap-1.5 p-1 rounded-xl ${state.isDarkMode ? 'bg-stone-900' : 'bg-stone-200/70'}">
                        <button onclick="window.app.setFormat('APP')"
                            class="py-2 px-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-all min-w-0 ${!isPaper ? 'bg-sky-600 text-white shadow' : `${c.textSub} hover:text-sky-600`}">
                            <i data-lucide="smartphone" class="w-4 h-4 shrink-0"></i>
                            <span class="truncate">${t.formatApp}</span>
                        </button>
                        <button onclick="window.app.setFormat('PAPER')"
                            class="py-2 px-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-all min-w-0 ${isPaper ? 'bg-emerald-600 text-white shadow' : `${c.textSub} hover:text-emerald-600`}">
                            <i data-lucide="pen-tool" class="w-4 h-4 shrink-0"></i>
                            <span class="truncate">${t.formatPaper}</span>
                        </button>
                    </div>
                    <p class="text-[11px] text-center mt-1.5 leading-snug break-words ${c.textMuted}">${t.formatSameHint}</p>
                </div>

                ${hasCapsule ? `
                <button onclick="window.app.openCapsuleModal()"
                    class="w-full py-2 px-3 rounded-xl border border-dashed text-xs font-semibold flex items-center justify-center gap-1.5 ${state.isDarkMode ? 'border-amber-700/60 text-amber-300 bg-amber-950/20' : 'border-amber-400/80 text-amber-800 bg-amber-50/70'}">
                    <i data-lucide="history" class="w-3.5 h-3.5"></i>
                    ${t.capsuleBtn}
                </button>` : ''}
            </div>

            <div class="shrink-0 pt-1">
                <button onclick="window.app.goToHistory()"
                    class="w-full py-3 rounded-xl border font-semibold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all ${c.btnSecondary}">
                    <i data-lucide="book-open" class="w-4 h-4"></i>
                    ${t.viewJournal}
                    ${count > 0 ? `<span class="text-xs opacity-60">(${count})</span>` : ''}
                </button>
            </div>
        </div>`;
    },

    // Phase 5: Rotating Cognitive Activation (includes -3, -7, and alternating -3 & -7!)
    activation: (state) => {
        const c = getClasses(state.isDarkMode);
        const t = getText(state.language);
        const ch = state.activationChallenge;
        if (!ch) return '';

        const intention = state.sessionMode === 'MORNING' ? state.pendingIntention : null;
        const checked = state.currentEntry.prospectiveCheck;

        return `
        <div class="flex-1 min-h-0 flex flex-col fade-in">
            ${progressBar(state)}

            <div class="shrink-0 flex items-center justify-between gap-2 mb-3">
                <div class="flex items-center gap-2 min-w-0">
                    <div class="p-2 rounded-xl border shrink-0 ${c.card}">
                        <i data-lucide="zap" class="w-4 h-4 sm:w-5 sm:h-5 text-amber-500"></i>
                    </div>
                    <h2 class="text-lg sm:text-xl font-bold font-serif truncate ${c.textMain}">${t.activationLabel}</h2>
                </div>
                <div id="timer-display" class="font-mono text-sm sm:text-base font-bold px-3 py-1 rounded-lg border shrink-0 ${c.card}">00:30</div>
            </div>

            <div class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3">
                ${intention && !checked ? `
                <div class="shrink-0 rounded-2xl border p-3 ${state.isDarkMode ? 'bg-amber-950/25 border-amber-800/60' : 'bg-amber-50 border-amber-200'}">
                    <div class="text-[10px] font-bold uppercase tracking-wider text-amber-600 mb-0.5">${t.intentionCheckTitle}</div>
                    <p class="text-xs sm:text-sm font-semibold mb-2 break-words ${c.textMain}">“${escapeHtml(intention.text)}”</p>
                    <div class="grid grid-cols-3 gap-1.5">
                        <button onclick="window.app.answerIntentionCheck('yes')" class="py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white">${t.intentionYes}</button>
                        <button onclick="window.app.answerIntentionCheck('almost')" class="py-1.5 rounded-lg text-xs font-bold bg-amber-500 text-white">${t.intentionAlmost}</button>
                        <button onclick="window.app.answerIntentionCheck('no')" class="py-1.5 rounded-lg text-xs font-semibold border ${c.btnSecondary}">${t.intentionNo}</button>
                    </div>
                </div>` : ''}

                <div class="flex-1 min-h-[200px] flex flex-col items-center justify-center text-center p-5 rounded-2xl border shadow-sm relative ${c.card}">
                    <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider mb-3 ${state.isDarkMode ? 'bg-sky-900/40 text-sky-300' : 'bg-sky-100 text-sky-800'}">
                        ${escapeHtml(ch.badge[state.language])}
                    </span>
                    <h3 class="text-xl sm:text-2xl font-bold font-serif mb-2 ${c.textMain}">${escapeHtml(ch.title[state.language])}</h3>
                    <p class="text-sm sm:text-base max-w-sm leading-relaxed mb-4 ${c.textSub}">${escapeHtml(ch.prompt[state.language])}</p>
                    <div class="px-4 py-2 rounded-xl border font-mono text-xs sm:text-sm font-semibold ${c.surface}">
                        ${escapeHtml(ch.example)}
                    </div>

                    <button onclick="window.app.cycleActivation()"
                        class="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border ${c.btnSecondary}">
                        <i data-lucide="shuffle" class="w-3.5 h-3.5"></i>
                        ${t.activationChange}
                    </button>

                    <div id="pause-overlay" class="${state.isPaused ? 'flex' : 'hidden'} absolute inset-0 items-center justify-center backdrop-blur-[2px] rounded-2xl ${state.isDarkMode ? 'bg-stone-950/60' : 'bg-white/60'}">
                        <span class="px-4 py-2 rounded-full border font-semibold text-sm shadow-md inline-flex items-center gap-2 ${c.card}">
                            <i data-lucide="pause" class="w-4 h-4"></i>
                            ${t.pausedLabel}
                        </span>
                    </div>
                </div>
            </div>

            <div class="shrink-0 flex items-center gap-2 pt-3">
                <button id="pause-btn" onclick="window.app.togglePause()" title="${state.isPaused ? t.resumeTitle : t.pauseTitle}"
                    class="p-3.5 rounded-xl border shadow-sm active:scale-95 transition-transform shrink-0 ${c.btnSecondary}">
                    <i data-lucide="${state.isPaused ? 'play' : 'pause'}" class="w-5 h-5"></i>
                </button>
                <button onclick="window.app.nextStep()"
                    class="flex-1 py-3.5 rounded-xl font-bold text-sm sm:text-base shadow-sm active:scale-[0.99] transition-transform inline-flex items-center justify-center gap-1.5 ${c.btnPrimary}">
                    <span>${t.activationReady}</span>
                    <i data-lucide="chevron-right" class="w-5 h-5"></i>
                </button>
            </div>
        </div>`;
    },

    stepForm: (state) => {
        const c = getClasses(state.isDarkMode);
        const t = getText(state.language);
        const activeSteps = store.getActiveSteps();
        const stepMeta = activeSteps.find((s) => s.step === state.currentStep);
        if (!stepMeta || !stepMeta.field) return '';

        const fieldName = stepMeta.field;
        const promptObj = state.sessionQuestions[fieldName];
        const promptText = promptObj ? promptObj.text[state.language] : '';
        const tipText = promptObj ? promptObj.tip[state.language] : '';
        const anchor = state.sensoryAnchors[fieldName];
        const deepenPrompt = state.deepenPromptIdx >= 0
            ? DEEPEN_PROMPTS[state.deepenPromptIdx % DEEPEN_PROMPTS.length][state.language]
            : '';
        const label = t.sectionLabels[fieldName] || '';
        const val = state.currentEntry[fieldName] || '';
        const isPaper = state.sessionFormat === 'PAPER';
        const isAnecdote = fieldName === 'anecdote';

        const moodRow = isAnecdote ? `
            <div class="shrink-0 mt-2">
                <div class="text-[10px] font-bold uppercase tracking-wider opacity-60 mb-1">${t.moodLabel}</div>
                <div class="grid grid-cols-6 gap-1">
                    ${MOOD_OPTIONS.map((m) => {
                        const sel = state.currentEntry.mood === m.id;
                        return `
                        <button type="button" data-mood-id="${m.id}" onclick="window.app.setMood('${m.id}')"
                            title="${m.label[state.language]}"
                            class="py-1.5 rounded-lg border text-base transition-all ${sel ? (state.isDarkMode ? 'bg-amber-900/40 border-amber-500 scale-105' : 'bg-amber-100 border-amber-500 scale-105') : `${c.surface} opacity-75 hover:opacity-100`}">
                            ${m.emoji}
                        </button>`;
                    }).join('')}
                </div>
            </div>` : '';

        return `
        <div class="flex-1 min-h-0 flex flex-col fade-in">
            ${progressBar(state)}

            <div class="shrink-0 flex items-center justify-between gap-2 mb-2.5">
                <div class="flex items-center gap-2 min-w-0">
                    <div class="p-2 rounded-xl border shrink-0 ${c.card}">
                        <i data-lucide="${stepMeta.icon}" class="w-4 h-4 sm:w-5 sm:h-5 ${state.sessionMode === 'MORNING' ? 'text-amber-500' : 'text-indigo-500'}"></i>
                    </div>
                    <div class="min-w-0">
                        <h2 class="text-lg sm:text-xl font-bold font-serif leading-tight ${c.textMain}">${label}</h2>
                        ${anchor ? `
                        <div class="text-[11px] font-medium opacity-75 flex items-start gap-1 mt-0.5 leading-snug ${c.textSub}">
                            <i data-lucide="${anchor.icon}" class="w-3 h-3 text-emerald-500 shrink-0 mt-0.5"></i>
                            <span class="break-words min-w-0">${escapeHtml(anchor.label[state.language])}: ${escapeHtml(anchor.hint[state.language])}</span>
                        </div>` : ''}
                    </div>
                </div>
                <div id="timer-display" class="font-mono text-sm sm:text-base font-bold px-3 py-1 rounded-lg border shrink-0 ${c.card}">02:00</div>
            </div>

            <div class="flex-1 min-h-0 flex flex-col p-3.5 sm:p-5 rounded-2xl border shadow-sm relative overflow-hidden ${c.card}">
                ${isPaper ? `
                    <div class="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-3 px-1">
                        <div class="w-11 h-11 rounded-2xl flex items-center justify-center ${state.isDarkMode ? 'bg-emerald-900/35 text-emerald-300' : 'bg-emerald-50 text-emerald-600'}">
                            <i data-lucide="pen-tool" class="w-5 h-5"></i>
                        </div>
                        <p id="prompt-text" class="text-xl sm:text-2xl font-serif font-bold leading-snug break-words ${c.textMain} ${state.isPaused ? 'blur-paused' : ''}">
                            ${escapeHtml(promptText)}
                        </p>
                        <p id="deepen-text" class="${deepenPrompt ? '' : 'hidden'} text-xs sm:text-sm font-semibold text-amber-600 dark:text-amber-300 px-3 py-1.5 rounded-xl ${state.isDarkMode ? 'bg-amber-900/25' : 'bg-amber-50'}">
                            ${escapeHtml(deepenPrompt)}
                        </p>
                        <p class="text-xs sm:text-sm ${c.textSub}">${t.paperHint}</p>
                        <div class="flex flex-wrap justify-center gap-1.5">
                            <button onclick="window.app.cycleDeepenPrompt()"
                                class="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${c.btnSecondary}">
                                <i data-lucide="sparkles" class="w-3 h-3 text-amber-500"></i>
                                ${t.deepenBtn}
                            </button>
                            <span class="inline-flex items-center gap-1 text-[11px] italic px-2.5 py-1 rounded-full ${state.isDarkMode ? 'bg-stone-800 text-stone-400' : 'bg-stone-100 text-stone-600'}">
                                ${escapeHtml(tipText)}
                            </span>
                        </div>
                        ${moodRow}
                    </div>
                ` : `
                    <div class="shrink-0 flex items-start justify-between gap-2 mb-2">
                        <p class="text-sm sm:text-base font-semibold leading-snug break-words min-w-0 ${c.textMain}">${escapeHtml(promptText)}</p>
                        <button onclick="window.app.cycleDeepenPrompt()" title="${t.deepenBtn}"
                            class="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-full border ${state.isDarkMode ? 'border-amber-800 text-amber-300 bg-amber-950/30' : 'border-amber-300 text-amber-800 bg-amber-50'}">
                            <i data-lucide="sparkles" class="w-3 h-3"></i>
                            <span class="hidden sm:inline">${t.deepenBtn}</span>
                        </button>
                    </div>
                    <p id="deepen-text" class="${deepenPrompt ? '' : 'hidden'} shrink-0 text-[11px] font-semibold mb-2 px-2.5 py-1.5 rounded-lg ${state.isDarkMode ? 'bg-amber-900/25 text-amber-200' : 'bg-amber-50 text-amber-900'}">
                        ${escapeHtml(deepenPrompt)}
                    </p>
                    <textarea id="step-textarea"
                        oninput="window.app.updateField('${fieldName}', this.value)"
                        class="flex-1 min-h-0 w-full p-3 rounded-xl border text-base leading-relaxed resize-none focus:outline-none focus:ring-2 ${state.sessionMode === 'MORNING' ? 'focus:ring-amber-400' : 'focus:ring-indigo-400'} ${c.surface} ${state.isPaused ? 'blur-paused pointer-events-none' : ''}"
                        placeholder="${t.writePlaceholder}"
                        ${state.isPaused ? 'disabled' : ''}>${escapeHtml(val)}</textarea>
                    <div id="voice-status-bar" class="hidden shrink-0 mt-1.5 px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 ${state.isDarkMode ? 'bg-stone-800 text-stone-200' : 'bg-stone-100 text-stone-700'}"></div>
                    ${moodRow}
                    <div class="shrink-0 mt-1.5 flex items-start justify-between gap-2 text-[11px] italic ${c.textSub}">
                        <div class="flex items-start gap-1.5 min-w-0">
                            <i data-lucide="info" class="w-3.5 h-3.5 shrink-0 mt-0.5"></i>
                            <span class="break-words">${escapeHtml(tipText)}</span>
                        </div>
                        <button onclick="window.app.openVoiceModal()" title="${t.menuVoice}"
                            class="not-italic shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full border opacity-75 hover:opacity-100 ${c.border}">
                            <i data-lucide="mic" class="w-3 h-3 inline -mt-0.5"></i>
                        </button>
                    </div>
                `}

                <div id="pause-overlay" class="${state.isPaused ? 'flex' : 'hidden'} absolute inset-0 items-center justify-center backdrop-blur-[2px] ${state.isDarkMode ? 'bg-stone-950/60' : 'bg-white/60'}">
                    <span class="px-4 py-2 rounded-full border font-semibold text-sm shadow-md inline-flex items-center gap-2 ${c.card}">
                        <i data-lucide="pause" class="w-4 h-4"></i>
                        ${t.pausedLabel}
                    </span>
                </div>
            </div>

            <div class="shrink-0 flex items-center gap-2 pt-3">
                <button id="pause-btn" onclick="window.app.togglePause()" title="${state.isPaused ? t.resumeTitle : t.pauseTitle}"
                    class="p-3.5 rounded-xl border shadow-sm active:scale-95 transition-transform shrink-0 ${c.btnSecondary}">
                    <i data-lucide="${state.isPaused ? 'play' : 'pause'}" class="w-5 h-5"></i>
                </button>
                ${!isPaper ? `
                <button id="voice-btn" onclick="window.app.toggleDictation('${fieldName}')" title="${t.voiceStart}"
                    class="p-3.5 rounded-xl border shadow-sm active:scale-95 transition-all shrink-0 ${c.btnSecondary}">
                    <i data-lucide="mic" class="w-5 h-5"></i>
                </button>` : ''}
                <button onclick="window.app.nextStep()"
                    class="flex-1 py-3.5 rounded-xl font-bold text-sm sm:text-base shadow-sm active:scale-[0.99] transition-transform inline-flex items-center justify-center gap-1.5 min-w-0 ${c.btnPrimary}">
                    <span class="truncate">${t.nextBtn}</span>
                    <i data-lucide="chevron-right" class="w-5 h-5 shrink-0"></i>
                </button>
            </div>
        </div>`;
    },

    encoding: (state) => {
        const c = getClasses(state.isDarkMode);
        const t = getText(state.language);
        const cfg = state.adaptiveConfig;
        const chainHint = buildChainHint(state.targetItems, state.language);
        const gridCols = state.targetItems.length <= 5 ? 'grid-cols-5' : state.targetItems.length === 6 ? 'grid-cols-3' : 'grid-cols-4';

        return `
        <div class="flex-1 min-h-0 flex flex-col fade-in">
            ${progressBar(state)}
            <div class="flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-center text-center gap-3.5 px-1">
                <div>
                    <span class="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider mb-1.5 ${state.isDarkMode ? 'bg-amber-900/35 text-amber-300' : 'bg-amber-100 text-amber-800'}">
                        ${t.encodeLevel(cfg.level, cfg.itemCount)}
                    </span>
                    <h2 class="text-2xl sm:text-3xl font-bold font-serif ${c.textMain}">${t.encodeTitle}</h2>
                </div>

                <div class="grid ${gridCols} gap-2 w-full max-w-md ${state.isPaused ? 'blur-paused' : ''}">
                    ${state.targetItems.map((i, idx) => `
                        <div class="p-2 rounded-2xl border shadow-sm flex flex-col items-center justify-center aspect-square relative ${c.card}">
                            <span class="absolute top-1 left-1.5 text-[9px] font-bold opacity-40">${idx + 1}</span>
                            <span class="text-2xl sm:text-3xl mb-0.5">${i.emoji}</span>
                            <span class="text-[9px] sm:text-[10px] font-bold uppercase tracking-tight opacity-75 truncate w-full text-center">${i.name[state.language]}</span>
                        </div>
                    `).join('')}
                </div>

                ${chainHint ? `<p class="text-xs italic max-w-sm leading-relaxed px-3 py-2 rounded-xl border ${c.surface} ${c.textSub}">${escapeHtml(chainHint)}</p>` : ''}

                <div id="timer-display" class="text-3xl font-mono font-bold px-5 py-1.5 rounded-2xl border ${c.card}">00:${String(cfg.encodingSeconds).padStart(2, '0')}</div>
            </div>

            <div class="shrink-0 flex items-center gap-2.5 pt-3">
                <button id="pause-btn" onclick="window.app.togglePause()"
                    class="p-3.5 rounded-xl border shadow-sm active:scale-95 transition-transform shrink-0 ${c.btnSecondary}">
                    <i data-lucide="${state.isPaused ? 'play' : 'pause'}" class="w-5 h-5"></i>
                </button>
                <button onclick="window.app.nextStep()"
                    class="flex-1 py-3.5 rounded-xl font-bold text-sm sm:text-base shadow-sm active:scale-[0.99] transition-transform ${c.btnPrimary}">
                    ${t.encodeReady}
                </button>
            </div>
        </div>`;
    },

    retrieval: (state) => {
        const c = getClasses(state.isDarkMode);
        const t = getText(state.language);
        const phase = state.retrievalPhase;
        const targetCount = state.targetItems.length;
        const isPaper = state.sessionFormat === 'PAPER';

        // Sub-phase 1: Free recall BEFORE revealing the grid (#7)
        if (phase === 'free') {
            return `
            <div class="flex-1 min-h-0 flex flex-col fade-in">
                ${progressBar(state)}
                <div class="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-4 px-1">
                    <div class="w-12 h-12 rounded-2xl flex items-center justify-center ${state.isDarkMode ? 'bg-amber-900/35 text-amber-300' : 'bg-amber-100 text-amber-700'}">
                        <i data-lucide="brain" class="w-6 h-6"></i>
                    </div>
                    <div class="max-w-sm">
                        <h2 class="text-2xl font-bold font-serif mb-1.5 ${c.textMain}">${t.freeRecallTitle}</h2>
                        <p class="text-xs sm:text-sm ${c.textSub}">${t.freeRecallSub}</p>
                    </div>
                    ${isPaper ? `
                        <p class="text-sm italic px-4 py-3 rounded-2xl border max-w-sm ${c.surface} ${c.textSub}">${t.freeRecallPaperHint}</p>
                    ` : `
                        <textarea id="free-recall-input"
                            oninput="window.app.updateFreeRecall(this.value)"
                            rows="3"
                            placeholder="${t.freeRecallPlaceholder}"
                            class="w-full max-w-sm p-3.5 rounded-2xl border text-base resize-none focus:outline-none focus:ring-2 focus:ring-amber-400 ${c.surface}">${escapeHtml(state.currentEntry.freeRecallText || '')}</textarea>
                    `}
                </div>
                <div class="shrink-0 pt-3">
                    <button onclick="window.app.advanceRetrievalPhase('grid')"
                        class="w-full py-3.5 rounded-xl font-bold text-sm sm:text-base shadow-sm active:scale-[0.99] transition-all inline-flex items-center justify-center gap-1.5 ${c.btnPrimary}">
                        <span>${t.freeRecallShowGrid}</span>
                        <i data-lucide="grid-3x3" class="w-4 h-4"></i>
                    </button>
                </div>
            </div>`;
        }

        // Sub-phase 3: Order / Position bonus (#8)
        if (phase === 'order' && state.orderQuestion) {
            const oq = state.orderQuestion;
            const qText = oq.type === 'first' ? t.orderQuestionFirst : t.orderQuestionLast;
            const answered = oq.answered !== null;

            return `
            <div class="flex-1 min-h-0 flex flex-col fade-in">
                ${progressBar(state)}
                <div class="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-4 px-1">
                    <div class="w-12 h-12 rounded-2xl flex items-center justify-center ${state.isDarkMode ? 'bg-indigo-900/35 text-indigo-300' : 'bg-indigo-100 text-indigo-700'}">
                        <i data-lucide="list-ordered" class="w-6 h-6"></i>
                    </div>
                    <h2 class="text-xl sm:text-2xl font-bold font-serif max-w-sm ${c.textMain}">${qText}</h2>
                    <div class="grid grid-cols-3 sm:grid-cols-5 gap-2 w-full max-w-md">
                        ${oq.options.map((item) => {
                            const isCorrectOpt = item.id === oq.correctId;
                            let cls = `${c.card} hover:border-amber-400`;
                            if (answered && isCorrectOpt) cls = 'bg-emerald-600 border-emerald-500 text-white';
                            else if (answered && !isCorrectOpt) cls = `${c.card} opacity-45`;
                            return `
                            <button onclick="window.app.answerOrderQuestion('${item.id}')" ${answered ? 'disabled' : ''}
                                class="p-3 rounded-2xl border flex flex-col items-center justify-center transition-all active:scale-95 ${cls}">
                                <span class="text-3xl mb-1">${item.emoji}</span>
                                <span class="text-[10px] font-bold uppercase truncate w-full text-center">${item.name[state.language]}</span>
                            </button>`;
                        }).join('')}
                    </div>
                    ${answered ? `
                        <p class="text-sm font-bold ${oq.answered ? 'text-emerald-500' : 'text-amber-500'}">
                            ${oq.answered ? t.orderCorrect : `${t.orderWrong} ${oq.correctItem.emoji} ${oq.correctItem.name[state.language]}`}
                        </p>
                    ` : ''}
                </div>
                <div class="shrink-0 pt-3">
                    <button onclick="window.app.analyzeAndFinish()"
                        class="w-full py-3.5 rounded-xl font-bold text-sm sm:text-base bg-amber-600 hover:bg-amber-500 text-white shadow-sm active:scale-[0.99] transition-all">
                        ${t.finishBtn}
                    </button>
                </div>
            </div>`;
        }

        // Sub-phase 2: Recognition grid with semantic distractors (#12)
        const selected = state.selectedItems;
        const gridSource = state.retrievalItems || [];

        const grid = gridSource.map((item) => {
            const isSel = selected.includes(item.id);
            const selClasses = state.isDarkMode
                ? 'bg-sky-600 border-sky-400 text-white ring-2 ring-sky-400/50'
                : 'bg-stone-800 border-stone-800 text-white ring-2 ring-amber-400/60';
            const unselClasses = `${c.card} hover:border-amber-400`;
            return `
            <button data-item-id="${item.id}" onclick="window.app.toggleMemoryItem('${item.id}')"
                class="p-2 rounded-xl border flex flex-col items-center justify-center transition-all active:scale-95 ${isSel ? selClasses : unselClasses}">
                <span class="text-2xl sm:text-3xl leading-none mb-1 pointer-events-none">${item.emoji}</span>
                <span class="text-[9px] sm:text-[10px] font-semibold uppercase tracking-tight truncate w-full text-center pointer-events-none">${item.name[state.language]}</span>
            </button>`;
        }).join('');

        return `
        <div class="flex-1 min-h-0 flex flex-col fade-in">
            ${progressBar(state)}
            <div class="shrink-0 text-center mb-2">
                <h2 class="text-xl sm:text-2xl font-bold font-serif ${c.textMain}">${t.retrieveTitle}</h2>
                <p id="retrieval-count" class="text-xs font-semibold mt-0.5 ${c.textSub}">${t.retrieveSubCount(selected.length, targetCount)}</p>
            </div>

            <div class="flex-1 min-h-0 overflow-y-auto pr-0.5 pb-1">
                <div id="retrieval-grid" class="grid grid-cols-5 gap-1.5 sm:gap-2">
                    ${grid}
                </div>
            </div>

            <div class="shrink-0 pt-3">
                <button onclick="window.app.advanceRetrievalPhase('order')"
                    class="w-full py-3.5 rounded-xl font-bold text-sm sm:text-base bg-amber-600 hover:bg-amber-500 text-white shadow-sm active:scale-[0.99] transition-all">
                    ${t.nextBtn}
                </button>
            </div>
        </div>`;
    },

    analysis: (state) => {
        const c = getClasses(state.isDarkMode);
        return `
        <div class="flex-1 flex flex-col items-center justify-center gap-4">
            <div class="w-12 h-12 border-4 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
            <p class="text-sm font-semibold ${c.textSub}">NeuroLog...</p>
        </div>`;
    },

    completed: (state) => {
        const c = getClasses(state.isDarkMode);
        const t = getText(state.language);
        const e = state.currentEntry;
        const maxScore = e.maxScore > 0 ? e.maxScore : 5;
        const isPaper = e.format === 'PAPER';
        const ratio = e.memoryScore / maxScore;
        const praise = ratio >= 0.95 ? t.feedbackPerfect : ratio >= 0.6 ? t.feedbackGood : t.feedbackRetry;
        const richness = e.richness;

        const cueBadges = richness
            ? Object.entries(richness.cues)
                .filter(([, ok]) => ok)
                .map(([key]) => `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${state.isDarkMode ? 'bg-emerald-900/35 text-emerald-300' : 'bg-emerald-100 text-emerald-800'}">${t.richnessCues[key]}</span>`)
                .join('')
            : '';

        return `
        <div class="flex-1 min-h-0 flex flex-col justify-between fade-in py-1">
            <div class="flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-center text-center gap-3 px-1">
                <div class="w-14 h-14 rounded-full flex items-center justify-center ${state.isDarkMode ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-100 text-amber-700'}">
                    <i data-lucide="award" class="w-7 h-7"></i>
                </div>

                <div>
                    <h2 class="text-2xl sm:text-3xl font-bold font-serif ${c.textMain}">${t.completedTitle}</h2>
                    <div class="flex flex-wrap justify-center gap-1.5 mt-2">
                        <span class="px-2.5 py-0.5 rounded-full text-xs font-bold ${state.isDarkMode ? 'bg-amber-900/40 text-amber-200 border border-amber-800' : 'bg-amber-100 text-amber-800 border border-amber-200'}">
                            ${t.scoreLabel(e.memoryScore, maxScore)}
                        </span>
                        <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 border ${isPaper ? (state.isDarkMode ? 'bg-emerald-900/35 border-emerald-800 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700') : (state.isDarkMode ? 'bg-sky-900/35 border-sky-800 text-sky-300' : 'bg-sky-50 border-sky-200 text-sky-700')}">
                            <i data-lucide="${isPaper ? 'pen-tool' : 'smartphone'}" class="w-3 h-3"></i>
                            ${isPaper ? t.completedPaperBadge : t.completedAppBadge}
                        </span>
                        ${!isPaper && e.freeRecallText ? `
                        <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold border ${c.card}">
                            ${t.freeRecallHits(e.freeRecallHits || 0, maxScore)}
                        </span>` : ''}
                        ${e.orderCorrect === true ? `
                        <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-600 text-white">
                            + ${t.orderCorrect}
                        </span>` : ''}
                    </div>
                </div>

                <p class="text-xs sm:text-sm font-medium ${c.textSub}">${praise}</p>

                ${richness && richness.words > 0 ? `
                <div class="w-full max-w-md rounded-2xl border p-3 text-left ${c.card}">
                    <div class="flex items-center justify-between mb-1.5">
                        <span class="text-[10px] font-bold uppercase tracking-wider opacity-60">${t.richnessTitle}</span>
                        <span class="text-xs font-bold">${t.richnessWords(richness.words)}</span>
                    </div>
                    <div class="flex flex-wrap gap-1">${cueBadges || `<span class="text-[11px] opacity-55">—</span>`}</div>
                </div>` : ''}

                <div class="w-full max-w-md text-left p-3.5 rounded-2xl border ${c.card}">
                    <div class="text-[10px] font-bold uppercase tracking-wider mb-1 text-amber-500 flex items-center gap-1.5">
                        <i data-lucide="lightbulb" class="w-3.5 h-3.5"></i> ${t.tipHeading}
                    </div>
                    <p class="font-bold text-sm ${c.textMain}">${escapeHtml(e.tipTitle || '')}</p>
                    <p class="text-xs mt-1 leading-relaxed break-words ${c.textSub}">${escapeHtml(e.tipDesc || e.feedback)}</p>
                </div>

                ${e.sessionType === 'EVENING' ? `
                <div class="w-full max-w-md text-left p-3 rounded-2xl border ${c.surface}">
                    <div class="text-[10px] font-bold uppercase tracking-wider mb-1.5 text-indigo-500">${t.intentionTitle}</div>
                    <div class="flex gap-1.5">
                        <input id="tomorrow-intention-input" type="text"
                            value="${escapeHtml(e.prospectiveIntention || '')}"
                            placeholder="${t.intentionPlaceholder}"
                            class="flex-1 min-w-0 px-3 py-2 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-400 ${c.card}">
                        <button onclick="window.app.saveIntentionFromCompleted()"
                            class="shrink-0 px-3 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white">
                            ${t.intentionSave}
                        </button>
                    </div>
                </div>` : ''}

                ${isPaper ? `<p class="text-[11px] opacity-75 ${c.textSub}">${t.paperSavedNote}</p>` : ''}
            </div>

            <div class="shrink-0 flex gap-2.5 pt-3">
                <button onclick="window.app.goHome()"
                    class="flex-1 py-3.5 rounded-xl border font-semibold text-sm active:scale-95 transition-transform ${c.btnSecondary}">
                    ${t.homeBtn}
                </button>
                <button onclick="window.app.goToHistory()"
                    class="flex-1 py-3.5 rounded-xl font-bold text-sm active:scale-95 transition-transform ${c.btnPrimary}">
                    ${t.viewJournal}
                </button>
            </div>
        </div>`;
    },

    history: (state) => {
        const c = getClasses(state.isDarkMode);
        const t = getText(state.language);
        const streak = calculateStreak(state.history);
        const appCount = state.history.filter((h) => h.format !== 'PAPER').length;
        const paperCount = state.history.filter((h) => h.format === 'PAPER').length;
        const weekly = computeWeeklyStats(state.history);
        const hasCapsule = Boolean(findTimeCapsuleEntry(state.history));

        let filtered = state.history;
        if (state.selectedFilterDate) {
            filtered = filtered.filter((h) => {
                const d = new Date(h.timestamp);
                const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
                return key === state.selectedFilterDate;
            });
        }

        const cards = filtered.length
            ? filtered.map((h) => historyCard(h, state.isDarkMode, t)).join('')
            : `<div class="text-center py-8 text-sm opacity-60 border-2 border-dashed rounded-2xl ${c.border}">
                ${state.selectedFilterDate ? t.emptyDate : t.emptyJournal}
               </div>`;

        return `
        <div class="flex-1 min-h-0 flex flex-col fade-in">
            <div class="shrink-0 flex items-center justify-between gap-2 mb-2.5">
                <h2 class="text-2xl font-bold font-serif truncate ${c.textMain}">${t.journalTitle}</h2>
                <div class="flex gap-1.5 shrink-0">
                    <button onclick="window.app.openWeeklyModal()" title="${t.weeklyBtn}"
                        class="p-2 rounded-full border ${c.iconBtn}"><i data-lucide="bar-chart-3" class="w-4 h-4 text-amber-500"></i></button>
                    ${hasCapsule ? `
                    <button onclick="window.app.openCapsuleModal()" title="${t.capsuleBtn}"
                        class="p-2 rounded-full border ${c.iconBtn}"><i data-lucide="history" class="w-4 h-4 text-indigo-500"></i></button>` : ''}
                    <button onclick="window.app.exportMarkdownData()" title="${t.menuExportMd}"
                        class="p-2 rounded-full border ${c.iconBtn}"><i data-lucide="file-text" class="w-4 h-4 text-emerald-500"></i></button>
                    <button onclick="window.app.exportLocalData()" title="${t.menuExport}"
                        class="p-2 rounded-full border ${c.iconBtn}"><i data-lucide="download" class="w-4 h-4"></i></button>
                    <button onclick="window.app.handleDriveSync()" title="${t.menuDrive}"
                        class="p-2 rounded-full border ${c.iconBtn} ${state.isSyncing ? 'animate-spin' : ''}"><i data-lucide="refresh-cw" class="w-4 h-4"></i></button>
                </div>
            </div>

            <div class="flex-1 min-h-0 overflow-y-auto pr-1 pb-4">
                <!-- Unified App / Paper / Average / Streak stats strip (#15) -->
                <div class="grid grid-cols-4 gap-1.5 mb-3">
                    <div class="rounded-xl border p-2 text-center ${c.card}">
                        <div class="text-sm font-bold text-sky-500">${appCount}</div>
                        <div class="text-[10px] opacity-65">${t.statsApp}</div>
                    </div>
                    <div class="rounded-xl border p-2 text-center ${c.card}">
                        <div class="text-sm font-bold text-emerald-500">${paperCount}</div>
                        <div class="text-[10px] opacity-65">${t.statsPaper}</div>
                    </div>
                    <div class="rounded-xl border p-2 text-center ${c.card}">
                        <div class="text-sm font-bold text-amber-500">${weekly.total ? `${weekly.avgScorePct}%` : '—'}</div>
                        <div class="text-[10px] opacity-65">${t.statsAvg}</div>
                    </div>
                    <div class="rounded-xl border p-2 text-center ${c.card}">
                        <div class="text-sm font-bold text-indigo-500">${streak}</div>
                        <div class="text-[10px] opacity-65">${t.statsStreak}</div>
                    </div>
                </div>

                ${calendar(state.history, state.calendarDate, state.selectedFilterDate, state.isDarkMode, t)}

                <div class="flex justify-between items-center mb-2.5 px-0.5">
                    <h3 class="font-bold text-sm ${c.textMain}">${state.selectedFilterDate ? t.dayEntries : t.allEntries}</h3>
                    ${state.selectedFilterDate ? `<button onclick="window.app.handleDateSelect(null)" class="text-xs font-semibold underline text-amber-500">${t.seeAll}</button>` : ''}
                </div>

                <div class="space-y-3">${cards}</div>
            </div>
        </div>`;
    }
};