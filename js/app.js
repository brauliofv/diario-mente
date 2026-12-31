// js/app.js
import '../css/style.css';
import { createIcons, icons } from 'lucide';
import { store } from './store.js';
import { Render } from './render.js';
import { AppStep, TIPS_DB } from './constants.js';
import { DriveService } from './driveService.js';
import { getText } from './i18n.js';
import { enrichHistory, parseBackupContent, serializeJsonBackup, serializeMarkdownBackup } from './backup.js';
import { VoiceService } from './voiceService.js';
import { LockService } from './lockService.js';
import {
    ACTIVATION_POOL,
    computeWeeklyStats,
    DEEPEN_PROMPTS,
    evaluateFreeRecall,
    findTimeCapsuleEntry,
    MOOD_OPTIONS
} from './dynamics.js';

const formatTime = (val) => {
    const safe = Math.max(0, val);
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m < 10 ? '0' + m : m}:${s < 10 ? '0' + s : s}`;
};

const playGentleChime = () => {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(528, ctx.currentTime);
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.7);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.72);
    } catch {}
};

class App {
    constructor() {
        this.root = document.getElementById('app-root');
        this.toastRoot = document.getElementById('toast-container');
        this.modalRoot = document.getElementById('modal-root');
        this.lockRoot = document.getElementById('lock-root');
        this.onboardingTimer = null;
        this.activeVoiceField = null;
        this.voiceBaseText = '';
        this.voiceInterimText = '';
        this.voiceModalOpen = false;
        this.isLocked = LockService.isEnabled();
        this.lockPinBuffer = '';
        this.lockError = '';
        this.lockBioSupported = false;

        store.subscribe(this.render.bind(this));
        store.init();

        try {
            DriveService.init((ok) => {
                if (ok) console.log('Drive API loaded');
            });
        } catch {}

        const fileInput = document.getElementById('import-file');
        if (fileInput) {
            fileInput.addEventListener('change', (e) => {
                const file = e.target.files?.[0];
                if (file) this.importLocalData(file);
                fileInput.value = '';
            });
        }

        VoiceService.subscribe((status) => {
            this.syncVoiceUI(status);
            if (this.voiceModalOpen) this.renderVoiceModalBody(status);
        });

        window.addEventListener('online', () => this.render(store.state));
        window.addEventListener('offline', () => this.render(store.state));

        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                if (LockService.isEnabled() && !this.isLocked) {
                    LockService.markBackgrounded();
                }
            } else if (LockService.shouldRelockFromBackground()) {
                this.lockNow();
            }
        });

        LockService.isBiometricSupported().then((ok) => {
            this.lockBioSupported = ok;
            if (this.isLocked) this.renderLockScreen();
        });

        this.render(store.state);
        if (this.isLocked) {
            this.renderLockScreen();
        } else {
            this.syncOnboardingAutoPlay(true);
        }
    }

    // ---------- Onboarding (7.5s story timer with pause/resume) ----------
    stopOnboardingAutoPlay() {
        if (this.onboardingTimer) {
            clearTimeout(this.onboardingTimer);
            this.onboardingTimer = null;
        }
    }

    syncOnboardingAutoPlay(resetRemaining = true) {
        this.stopOnboardingAutoPlay();
        if (store.state.currentStep !== AppStep.ONBOARDING) return;

        const DURATION = 7500;
        if (resetRemaining || typeof this.onboardingRemainingMs !== 'number' || this.onboardingRemainingMs <= 0) {
            this.onboardingRemainingMs = DURATION;
        }
        if (store.state.onboardingPaused) return;

        this.onboardingStartedAt = Date.now();
        this.onboardingTimer = setTimeout(() => {
            if (store.state.currentStep !== AppStep.ONBOARDING || store.state.onboardingPaused) return;
            const total = getText(store.state.language).onboardingSlides.length;
            const nextIdx = (store.state.onboardingIndex + 1) % total;
            store.setOnboardingIndex(nextIdx);
            this.syncOnboardingAutoPlay(true);
        }, this.onboardingRemainingMs);
    }

    toggleOnboardingPause() {
        const nowPaused = !store.state.onboardingPaused;
        store.state.onboardingPaused = nowPaused;

        if (nowPaused) {
            const elapsed = this.onboardingStartedAt ? Date.now() - this.onboardingStartedAt : 0;
            this.onboardingRemainingMs = Math.max(250, (this.onboardingRemainingMs || 7500) - elapsed);
            this.stopOnboardingAutoPlay();
        } else {
            this.syncOnboardingAutoPlay(false);
        }

        const bar = document.getElementById('onboarding-active-bar');
        if (bar) bar.classList.toggle('story-bar-paused', nowPaused);

        const btn = document.getElementById('onboarding-pause-btn');
        if (btn) {
            const t = getText(store.state.language);
            btn.title = nowPaused ? t.resumeTitle : t.pauseTitle;
            btn.setAttribute('aria-label', nowPaused ? t.resumeTitle : t.pauseTitle);
            btn.innerHTML = `<i data-lucide="${nowPaused ? 'play' : 'pause'}" class="w-3.5 h-3.5"></i>`;
            createIcons({ icons });
        }
    }

    chooseLanguage(lang) {
        store.setLanguage(lang, true);
        this.syncOnboardingAutoPlay(true);
    }

    toggleLanguage() {
        const nextLang = store.state.language === 'es' ? 'en' : 'es';
        store.setLanguage(nextLang, false);
        const t = getText(nextLang);
        this.showToast(t.toastLangSwitched, 'info');
    }

    openOnboarding() {
        store.openOnboarding();
        this.syncOnboardingAutoPlay(true);
    }

    goOnboardingSlide(idx) {
        store.setOnboardingIndex(idx);
        this.syncOnboardingAutoPlay(true);
    }

    finishOnboarding() {
        this.stopOnboardingAutoPlay();
        store.completeOnboarding();
    }

    // ---------- Theme & Format ----------
    toggleTheme() {
        store.toggleTheme();
    }

    setFormat(format) {
        store.setSessionFormat(format);
    }

    // ---------- Navigation ----------
    startSession(mode) {
        this.stopOnboardingAutoPlay();
        store.startSession(mode);
        const firstStep = store.getActiveSteps()[0];
        this.startTimer(firstStep.duration);
    }

    goHome() {
        VoiceService.cancel();
        store.clearTimer();
        store.state.isPaused = false;
        this.stopOnboardingAutoPlay();
        this.closeModal();
        store.setStep(AppStep.WELCOME);
    }

    goToHistory() {
        VoiceService.cancel();
        store.clearTimer();
        store.state.isPaused = false;
        this.stopOnboardingAutoPlay();
        this.closeModal();
        store.setStep(AppStep.HISTORY);
    }

    requestBack() {
        const activeSteps = store.getActiveSteps();
        if (activeSteps.some((s) => s.step === store.state.currentStep)) {
            this.openConfirmLeave();
            return;
        }
        this.goHome();
    }

    // ---------- Phase 5 Session Helpers ----------
    cycleActivation() {
        const currentId = store.state.activationChallenge?.id;
        const idx = ACTIVATION_POOL.findIndex((c) => c.id === currentId);
        const next = ACTIVATION_POOL[(idx + 1) % ACTIVATION_POOL.length];
        store.setActivationChallenge(next);
        this.startTimer(30);
    }

    answerIntentionCheck(val) {
        store.recordProspectiveCheck(val);
    }

    saveIntentionFromCompleted() {
        const t = getText(store.state.language);
        const input = document.getElementById('tomorrow-intention-input');
        const val = input ? input.value.trim() : '';
        if (!val) return;
        store.saveTomorrowIntention(val);
        this.showToast(t.intentionSaved, 'success');
    }

    cycleDeepenPrompt() {
        store.state.deepenPromptIdx = (store.state.deepenPromptIdx + 1) % DEEPEN_PROMPTS.length;
        const el = document.getElementById('deepen-text');
        if (el) {
            el.innerText = DEEPEN_PROMPTS[store.state.deepenPromptIdx][store.state.language];
            el.classList.remove('hidden');
        }
    }

    setMood(moodId) {
        store.state.currentEntry.mood = store.state.currentEntry.mood === moodId ? '' : moodId;
        document.querySelectorAll('button[data-mood-id]').forEach((btn) => {
            const sel = btn.dataset.moodId === store.state.currentEntry.mood;
            const dark = store.state.isDarkMode;
            btn.classList.toggle('scale-105', sel);
            btn.classList.toggle('border-amber-500', sel);
            btn.classList.toggle(dark ? 'bg-amber-900/40' : 'bg-amber-100', sel);
            btn.classList.toggle('opacity-75', !sel);
        });
    }

    toggleFavoriteEntry(entryId) {
        const t = getText(store.state.language);
        store.toggleFavorite(entryId);
        this.showToast(t.weeklyFavSaved, 'success');
    }

    // ---------- Timer ----------
    startTimer(seconds) {
        store.clearTimer();
        store.state.timer = seconds;
        const t = getText(store.state.language);

        const paint = (val) => {
            const el = document.getElementById('timer-display');
            if (!el) return;
            if (val > 0) {
                el.innerText = formatTime(val);
                el.classList.toggle('text-red-500', val <= 10);
                el.classList.toggle('animate-pulse', val <= 10);
            } else {
                el.innerText = t.timeUp;
                el.classList.remove('text-red-500');
                el.classList.add('text-amber-500', 'animate-pulse');
            }
        };

        paint(seconds);
        if (seconds <= 0) return;

        store.state.timerInterval = setInterval(() => {
            if (store.state.isPaused) return;
            store.state.timer--;
            paint(store.state.timer);

            if (store.state.timer <= 0) {
                store.clearTimer();
                if (store.state.sessionFormat === 'PAPER') {
                    playGentleChime();
                    if (navigator.vibrate) {
                        try { navigator.vibrate([120, 80, 120]); } catch {}
                    }
                }
            }
        }, 1000);
    }

    togglePause() {
        if (!store.state.isPaused && (VoiceService.isRecording || VoiceService.isTranscribing)) {
            VoiceService.stop();
        }
        store.state.isPaused = !store.state.isPaused;
        const paused = store.state.isPaused;
        const t = getText(store.state.language);

        const textarea = document.getElementById('step-textarea');
        if (textarea) {
            textarea.disabled = paused;
            textarea.classList.toggle('blur-paused', paused);
            textarea.classList.toggle('pointer-events-none', paused);
            if (!paused) textarea.focus();
        }

        const promptText = document.getElementById('prompt-text');
        if (promptText) promptText.classList.toggle('blur-paused', paused);

        const overlay = document.getElementById('pause-overlay');
        if (overlay) {
            overlay.classList.toggle('hidden', !paused);
            overlay.classList.toggle('flex', paused);
        }

        const btn = document.getElementById('pause-btn');
        if (btn) {
            btn.title = paused ? t.resumeTitle : t.pauseTitle;
            btn.innerHTML = `<i data-lucide="${paused ? 'play' : 'pause'}" class="w-5 h-5"></i>`;
            createIcons({ icons });
        }
    }

    updateField(field, value) {
        store.state.currentEntry[field] = value;
    }

    nextStep() {
        VoiceService.cancel();
        this.voiceBaseText = '';
        this.voiceInterimText = '';
        store.state.isPaused = false;
        const activeSteps = store.getActiveSteps();
        const idx = activeSteps.findIndex((s) => s.step === store.state.currentStep);
        if (idx === -1) return;

        if (idx >= activeSteps.length - 1) {
            this.analyzeAndFinish();
            return;
        }

        const nextMeta = activeSteps[idx + 1];
        const duration = nextMeta.step === AppStep.MEMORY_ENCODING
            ? store.state.adaptiveConfig.encodingSeconds
            : nextMeta.duration;

        if (nextMeta.step === AppStep.MEMORY_RETRIEVAL) {
            store.state.retrievalPhase = 'free';
        }

        store.setStep(nextMeta.step);
        if (duration > 0) this.startTimer(duration);
        else store.clearTimer();
    }

    // ---------- Retrieval Phases: Free -> Grid -> Order ----------
    updateFreeRecall(val) {
        store.state.currentEntry.freeRecallText = val;
    }

    advanceRetrievalPhase(phase) {
        if (phase === 'grid') {
            const evalRes = evaluateFreeRecall(
                store.state.currentEntry.freeRecallText,
                store.state.targetItems,
                store.state.language
            );
            store.state.currentEntry.freeRecallHits = evalRes.hits;
            store.state.retrievalPhase = 'grid';
            store.notify();
            return;
        }
        if (phase === 'order') {
            store.state.retrievalPhase = 'order';
            store.notify();
        }
    }

    answerOrderQuestion(itemId) {
        const oq = store.state.orderQuestion;
        if (!oq || oq.answered !== null) return;
        oq.answered = itemId === oq.correctId;
        store.state.currentEntry.orderCorrect = oq.answered;
        store.notify();
    }

    toggleMemoryItem(id) {
        const selected = store.state.selectedItems;
        const existingIdx = selected.indexOf(id);
        const nowSelected = existingIdx === -1;

        if (nowSelected) selected.push(id);
        else selected.splice(existingIdx, 1);

        const btn = document.querySelector(`button[data-item-id="${id}"]`);
        if (btn) {
            const isDark = store.state.isDarkMode;
            const selClasses = isDark
                ? ['bg-sky-600', 'border-sky-400', 'text-white', 'ring-2', 'ring-sky-400/50']
                : ['bg-stone-800', 'border-stone-800', 'text-white', 'ring-2', 'ring-amber-400/60'];
            const unselClasses = isDark
                ? ['bg-stone-900', 'border-stone-800', 'text-stone-100', 'hover:border-amber-400']
                : ['bg-white', 'border-stone-200/90', 'text-stone-800', 'hover:border-amber-400'];

            btn.classList.remove(...(nowSelected ? unselClasses : selClasses));
            btn.classList.add(...(nowSelected ? selClasses : unselClasses));
        }

        const countEl = document.getElementById('retrieval-count');
        if (countEl) {
            const t = getText(store.state.language);
            countEl.innerText = t.retrieveSubCount(selected.length, store.state.targetItems.length);
        }
    }

    async analyzeAndFinish() {
        store.clearTimer();
        store.state.isPaused = false;
        store.setStep(AppStep.ANALYSIS);

        const targetIds = store.state.targetItems.map((i) => i.id);
        const maxScore = Math.max(1, targetIds.length);
        const selected = store.state.selectedItems;
        const correct = selected.filter((id) => targetIds.includes(id)).length;
        const wrong = selected.length - correct;
        const score = Math.max(0, correct - wrong);

        await new Promise((r) => setTimeout(r, 750));

        const t = getText(store.state.language);
        const ratio = score / maxScore;
        const pool = ratio >= 0.6
            ? (store.state.sessionMode === 'MORNING' ? TIPS_DB.MORNING : TIPS_DB.EVENING)
            : TIPS_DB.RECOVERY;
        const tip = pool[Math.floor(Math.random() * pool.length)];
        const tipTitle = tip.title[store.state.language];
        const tipDesc = tip.desc[store.state.language];
        const feedback = t.feedbackTemplate(score, tipTitle, tipDesc, maxScore);

        store.saveSession(feedback, score, maxScore, tipTitle, tipDesc);
        store.setStep(AppStep.COMPLETED);
    }

    // ---------- Calendar ----------
    calendarNav(dir) {
        if (dir === 1) store.nextMonth();
        else store.prevMonth();
    }

    handleDateSelect(dateStr) {
        store.selectDate(dateStr);
    }

    // ---------- Drive Sync & Dual Backup ----------
    async handleDriveSync() {
        const t = getText(store.state.language);
        this.closeModal();
        if (!navigator.onLine) {
            this.showToast(t.toastOffline, 'warning');
            return;
        }
        store.setState({ isSyncing: true });
        try {
            await DriveService.signIn();
            const merged = await DriveService.sync(enrichHistory(store.state.history));
            store.updateHistory(enrichHistory(merged));
            this.showToast(t.toastSyncOk, 'success');
        } catch (e) {
            console.error(e);
            const code = e?.code || e?.message || '';
            if (code === 'SCRIPT_NOT_LOADED') {
                this.showToast(t.toastDriveNotReady, 'warning');
            } else if (code === 'popup_failed_to_open') {
                this.showToast(t.toastDrivePopupBlocked, 'warning');
            } else if (code === 'popup_closed') {
                this.showToast(t.toastSyncErr, 'info');
            } else {
                const detail = e?.message && e.message !== 'popup_closed' ? ` (${e.message.slice(0, 60)})` : '';
                this.showToast(`${t.toastSyncErr}${detail}`, 'error');
            }
        } finally {
            store.setState({ isSyncing: false });
        }
    }

    _downloadFile(content, filename, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = filename;
        link.href = url;
        link.click();
        URL.revokeObjectURL(url);
    }

    exportLocalData() {
        const t = getText(store.state.language);
        this.closeModal();
        const dataStr = serializeJsonBackup(store.state.history);
        const dateTag = new Date().toISOString().split('T')[0];
        this._downloadFile(dataStr, `neurolog-backup-${dateTag}.json`, 'application/json');
        this.showToast(t.toastExportOk, 'success');
    }

    exportMarkdownData() {
        const t = getText(store.state.language);
        this.closeModal();
        const mdStr = serializeMarkdownBackup(store.state.history, store.state.language);
        const dateTag = new Date().toISOString().split('T')[0];
        this._downloadFile(mdStr, `neurolog-journal-${dateTag}.md`, 'text/markdown;charset=utf-8');
        this.showToast(t.toastExportMdOk, 'success');
    }

    triggerImport() {
        this.closeModal();
        const fileInput = document.getElementById('import-file');
        if (fileInput) fileInput.click();
    }

    importLocalData(file) {
        const t = getText(store.state.language);
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const parsed = parseBackupContent(e.target.result, file.name);
                const currentMap = new Map(store.state.history.map((i) => [i.id, i]));
                let added = 0;
                parsed.forEach((item) => {
                    if (item && item.id && !currentMap.has(item.id)) {
                        currentMap.set(item.id, item);
                        added++;
                    }
                });
                const merged = Array.from(currentMap.values()).sort((a, b) => b.timestamp - a.timestamp);
                store.updateHistory(merged);
                this.showToast(t.toastImportOk(added), 'success');
            } catch (err) {
                console.error(err);
                this.showToast(err?.message === 'INVALID_BACKUP' ? t.toastImportInvalid : t.toastImportErr, 'error');
            }
        };
        reader.readAsText(file);
    }

    // ---------- Offline Voice Dictation ----------
    async toggleDictation(fieldName) {
        const t = getText(store.state.language);
        if (store.state.isPaused) return;

        if (VoiceService.isRecording) {
            VoiceService.stop();
            return;
        }
        if (VoiceService.isTranscribing) return;

        this.activeVoiceField = fieldName;
        this.voiceBaseText = (store.state.currentEntry[fieldName] || '').trimEnd();
        this.voiceInterimText = '';

        await VoiceService.start({
            lang: store.state.language,
            onTranscript: (text, isFinal) => {
                if (!text) return;
                if (isFinal) {
                    const prev = (store.state.currentEntry[fieldName] || '').trimEnd();
                    const updated = prev ? `${prev} ${text}` : text;
                    store.state.currentEntry[fieldName] = updated;
                    this.voiceBaseText = updated;
                    this.voiceInterimText = '';
                    const textarea = document.getElementById('step-textarea');
                    if (textarea) {
                        textarea.value = updated;
                        textarea.scrollTop = textarea.scrollHeight;
                    }
                } else {
                    this.voiceInterimText = text;
                }
                this.syncVoiceUI(VoiceService.getStatus());
            },
            onStreamUpdate: (committed, interim, isFinal) => {
                const base = this.voiceBaseText || '';
                const cleanCommit = committed || '';
                let updated = base;
                if (cleanCommit) {
                    if (!base) updated = cleanCommit;
                    else if (base.endsWith('\n') || cleanCommit.startsWith('\n')) updated = `${base}${cleanCommit}`;
                    else updated = `${base} ${cleanCommit}`;
                }
                store.state.currentEntry[fieldName] = updated;
                const textarea = document.getElementById('step-textarea');
                if (textarea && textarea.value !== updated) {
                    textarea.value = updated;
                    textarea.scrollTop = textarea.scrollHeight;
                }
                this.voiceInterimText = isFinal ? '' : (interim || '');
                if (isFinal) this.voiceBaseText = updated.trimEnd();
                this.syncVoiceUI(VoiceService.getStatus());
            },
            onError: (code, detail) => {
                this.voiceInterimText = '';
                this.syncVoiceUI(VoiceService.getStatus());
                if (code === 'MIC_DENIED') this.showToast(t.voiceToastMicDenied, 'error');
                else if (code === 'AUDIO_CAPTURE') this.showToast(t.voiceToastAudioCapture, 'error');
                else if (code === 'LANG_UNSUPPORTED') this.showToast(t.voiceToastLangUnsupported, 'warning');
                else if (code === 'SILENCE_ONLY') this.showToast(t.voiceToastSilence, 'info');
                else if (code === 'OFFLINE_NATIVE_UNAVAILABLE') {
                    this.showToast(t.voiceToastOfflineNative, 'warning');
                    this.openVoiceModal();
                } else if (code === 'NEED_TINYASR_DOWNLOAD') {
                    this.showToast(t.voiceToastNeedTinyAsr, 'warning');
                    this.openVoiceModal();
                } else if (code === 'TINYASR_ERROR') {
                    this.showToast(detail ? `${t.voiceToastTinyAsrError} (${detail.slice(0, 60)})` : t.voiceToastTinyAsrError, 'error');
                } else if (code === 'UNSUPPORTED') this.showToast(t.voiceToastUnsupported, 'warning');
                else if (code === 'NO_SPEECH') this.showToast(t.voiceToastNoSpeech, 'info');
                else this.showToast(detail ? `${t.voiceToastError} (${detail})` : t.voiceToastError, 'error');
            }
        });
    }

    syncVoiceUI(status) {
        const t = getText(store.state.language);
        const btn = document.getElementById('voice-btn');
        const bar = document.getElementById('voice-status-bar');
        const dark = store.state.isDarkMode;

        if (btn) {
            btn.className = 'p-3.5 rounded-xl border shadow-sm active:scale-95 transition-all shrink-0 ';
            if (status.isRecording) {
                btn.className += 'bg-rose-600 border-rose-500 text-white animate-pulse';
                btn.title = t.voiceStop;
                btn.innerHTML = '<i data-lucide="square" class="w-5 h-5 fill-white"></i>';
            } else if (status.isTranscribing) {
                btn.className += 'bg-sky-600 border-sky-500 text-white';
                btn.title = t.voiceTranscribing;
                btn.innerHTML = '<i data-lucide="loader-2" class="w-5 h-5 animate-spin"></i>';
            } else {
                btn.className += dark
                    ? 'bg-stone-900 border-stone-700 text-stone-200 hover:bg-stone-800'
                    : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50';
                btn.title = t.voiceStart;
                btn.innerHTML = '<i data-lucide="mic" class="w-5 h-5"></i>';
            }
            createIcons({ icons });
        }

        if (bar) {
            if (status.isRecording) {
                bar.classList.remove('hidden');
                bar.innerHTML = `
                    <span class="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0"></span>
                    <span class="truncate min-w-0">${this.voiceInterimText ? this._escapeInline(this.voiceInterimText) : t.voiceListening}</span>`;
            } else if (status.isTranscribing) {
                bar.classList.remove('hidden');
                bar.innerHTML = `
                    <i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin shrink-0 text-sky-500"></i>
                    <span class="truncate min-w-0">${t.voiceTranscribing}</span>`;
                createIcons({ icons });
            } else {
                bar.classList.add('hidden');
                bar.innerHTML = '';
            }
        }
    }

    _escapeInline(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    setVoiceEngine(pref) {
        VoiceService.setEnginePref(pref);
    }

    async downloadTinyAsrModel(langKey) {
        const t = getText(store.state.language);
        const label = langKey === 'en' ? 'English' : 'Español';
        try {
            await VoiceService.downloadModel(langKey);
            this.showToast(t.voiceToastDownloaded(label), 'success');
        } catch (err) {
            console.error(err);
            this.showToast(t.voiceToastDownloadErr, 'error');
        }
    }

    async deleteTinyAsrModel(langKey) {
        const t = getText(store.state.language);
        const label = langKey === 'en' ? 'English' : 'Español';
        await VoiceService.deleteModel(langKey);
        this.showToast(t.voiceToastDeleted(label), 'info');
    }

    // ---------- In-App Toasts & Modals ----------
    showToast(message, type = 'info') {
        if (!this.toastRoot) return;
        const tone = {
            success: 'bg-emerald-600 text-white border-emerald-500',
            error: 'bg-rose-600 text-white border-rose-500',
            warning: 'bg-amber-600 text-white border-amber-500',
            info: 'bg-stone-800 text-white border-stone-700'
        }[type];

        const el = document.createElement('div');
        el.className = `toast-enter max-w-sm px-4 py-2.5 rounded-2xl border shadow-lg text-xs font-semibold text-center leading-snug break-words ${tone}`;
        el.innerText = message;

        this.toastRoot.innerHTML = '';
        this.toastRoot.appendChild(el);

        setTimeout(() => {
            el.classList.remove('toast-enter');
            el.classList.add('toast-exit');
            setTimeout(() => el.remove(), 220);
        }, 2800);
    }

    closeModal() {
        this.voiceModalOpen = false;
        if (this.modalRoot) this.modalRoot.innerHTML = '';
    }

    openCapsuleModal() {
        const capsule = findTimeCapsuleEntry(store.state.history);
        if (!capsule || !this.modalRoot) return;
        const t = getText(store.state.language);
        const dark = store.state.isDarkMode;
        const panel = dark ? 'bg-stone-900 border-stone-800 text-stone-100' : 'bg-white border-stone-200 text-stone-800';
        const e = capsule.entry;
        const previewLines = ['morning', 'afternoon', 'anecdote']
            .filter((k) => e[k] && String(e[k]).trim().length > 0)
            .map((k) => `<div class="text-left"><div class="text-[10px] font-bold uppercase opacity-60">${t.sectionLabels[k]}</div><p class="text-xs sm:text-sm italic break-words">${this._escapeInline(e[k])}</p></div>`)
            .join('');

        this.modalRoot.innerHTML = `
        <div class="fixed inset-0 z-[110] bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4" onclick="if(event.target===this) window.app.closeModal()">
            <div class="w-full max-w-sm max-h-[88dvh] overflow-y-auto rounded-2xl border shadow-2xl p-5 fade-in ${panel}">
                <div class="flex items-center justify-between gap-2 mb-2">
                    <h3 class="font-bold font-serif text-lg flex items-center gap-2 min-w-0">
                        <i data-lucide="history" class="w-4 h-4 shrink-0 text-amber-500"></i>
                        <span class="truncate">${t.capsuleTitle}</span>
                    </h3>
                    <button onclick="window.app.closeModal()" class="p-1.5 rounded-full hover:bg-black/10"><i data-lucide="x" class="w-4 h-4"></i></button>
                </div>
                <p class="text-xs opacity-75 mb-4 break-words">${t.capsulePrompt(capsule.daysAgo)}</p>
                <div id="capsule-secret" class="hidden space-y-2.5 p-3.5 rounded-xl border mb-4 ${dark ? 'bg-stone-950 border-stone-800' : 'bg-[#FAF9F6] border-stone-200'}">
                    <div class="text-xs font-bold">${this._escapeInline(e.date || '')}</div>
                    ${previewLines || `<p class="text-xs opacity-70">${t.paperSessionLabel}</p>`}
                </div>
                <button id="capsule-toggle-btn" onclick="const s=document.getElementById('capsule-secret'); const show=s.classList.toggle('hidden'); this.innerText=show?'${t.capsuleReveal}':'${t.capsuleHide}';"
                    class="w-full py-2.5 rounded-xl font-bold text-sm bg-amber-600 hover:bg-amber-500 text-white">
                    ${t.capsuleReveal}
                </button>
            </div>
        </div>`;
        createIcons({ icons });
    }

    openWeeklyModal() {
        if (!this.modalRoot) return;
        const t = getText(store.state.language);
        const dark = store.state.isDarkMode;
        const panel = dark ? 'bg-stone-900 border-stone-800 text-stone-100' : 'bg-white border-stone-200 text-stone-800';
        const stats = computeWeeklyStats(store.state.history);
        const diff = stats.prevAvgScorePct !== null ? stats.avgScorePct - stats.prevAvgScorePct : null;
        const moodObj = stats.topMood ? MOOD_OPTIONS.find((m) => m.id === stats.topMood) : null;

        this.modalRoot.innerHTML = `
        <div class="fixed inset-0 z-[110] bg-stone-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4" onclick="if(event.target===this) window.app.closeModal()">
            <div class="w-full max-w-sm max-h-[88dvh] overflow-y-auto rounded-2xl border shadow-2xl p-5 fade-in ${panel}">
                <div class="flex items-center justify-between gap-2 mb-3">
                    <h3 class="font-bold font-serif text-base sm:text-lg flex items-center gap-2 min-w-0">
                        <i data-lucide="bar-chart-3" class="w-4 h-4 shrink-0 text-amber-500"></i>
                        <span class="truncate">${t.weeklyTitle}</span>
                    </h3>
                    <button onclick="window.app.closeModal()" class="p-1.5 rounded-full hover:bg-black/10"><i data-lucide="x" class="w-4 h-4"></i></button>
                </div>

                ${stats.total === 0 ? `<p class="text-xs opacity-70 text-center py-6">${t.weeklyEmpty}</p>` : `
                    <div class="grid grid-cols-2 gap-2 mb-3">
                        <div class="rounded-xl border p-3 text-center ${dark ? 'bg-stone-950 border-stone-800' : 'bg-[#FAF9F6] border-stone-200'}">
                            <div class="text-2xl font-bold">${stats.total}</div>
                            <div class="text-[11px] opacity-65">${t.weeklySessions}</div>
                            <div class="text-[10px] opacity-60 mt-1">${stats.app} ${t.statsApp} · ${stats.paper} ${t.statsPaper}</div>
                        </div>
                        <div class="rounded-xl border p-3 text-center ${dark ? 'bg-stone-950 border-stone-800' : 'bg-[#FAF9F6] border-stone-200'}">
                            <div class="text-2xl font-bold text-amber-500">${stats.avgScorePct}%</div>
                            <div class="text-[11px] opacity-65">${t.weeklyAvg}</div>
                            ${diff !== null ? `<div class="text-[10px] font-semibold mt-1 ${diff >= 0 ? 'text-emerald-500' : 'text-rose-500'}">${diff >= 0 ? t.weeklyTrendUp(diff) : t.weeklyTrendDown(diff)}</div>` : ''}
                        </div>
                    </div>

                    ${moodObj ? `
                    <div class="rounded-xl border px-3 py-2 mb-3 flex items-center justify-between text-xs ${dark ? 'bg-stone-950 border-stone-800' : 'bg-[#FAF9F6] border-stone-200'}">
                        <span class="opacity-70">${t.weeklyTopMood}</span>
                        <span class="font-bold">${moodObj.emoji} ${moodObj.label[store.state.language]}</span>
                    </div>` : ''}

                    ${stats.anecdotes.length ? `
                    <div>
                        <div class="text-[10px] font-bold uppercase tracking-wider opacity-60 mb-1.5">${t.weeklyPickFav}</div>
                        <div class="space-y-1.5">
                            ${stats.anecdotes.slice(0, 5).map((a) => `
                                <button onclick="window.app.toggleFavoriteEntry('${a.id}'); window.app.openWeeklyModal();"
                                    class="w-full text-left p-2.5 rounded-xl border flex items-start gap-2 transition-colors ${a.isFavorite ? (dark ? 'border-amber-500 bg-amber-950/30' : 'border-amber-400 bg-amber-50') : (dark ? 'border-stone-800 hover:bg-stone-800/70' : 'border-stone-200 hover:bg-stone-50')}">
                                    <i data-lucide="star" class="w-3.5 h-3.5 shrink-0 mt-0.5 ${a.isFavorite ? 'text-amber-500 fill-amber-400' : 'opacity-40'}"></i>
                                    <div class="min-w-0">
                                        <div class="text-[10px] opacity-60">${this._escapeInline(a.date)}</div>
                                        <div class="text-xs italic break-words">${this._escapeInline(a.text)}</div>
                                    </div>
                                </button>
                            `).join('')}
                        </div>
                    </div>` : ''}
                `}
            </div>
        </div>`;
        createIcons({ icons });
    }

    openMenu() {
        if (!this.modalRoot) return;
        this.voiceModalOpen = false;
        const t = getText(store.state.language);
        const dark = store.state.isDarkMode;
        const panel = dark ? 'bg-stone-900 border-stone-800 text-stone-100' : 'bg-white border-stone-200 text-stone-800';
        const row = dark ? 'hover:bg-stone-800 text-stone-200' : 'hover:bg-stone-100 text-stone-700';

        this.modalRoot.innerHTML = `
        <div class="fixed inset-0 z-[110] bg-stone-950/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-4" onclick="if(event.target===this) window.app.closeModal()">
            <div class="w-full max-w-sm max-h-[88dvh] overflow-y-auto rounded-2xl border shadow-2xl p-4 sm:p-5 fade-in ${panel}">
                <div class="flex items-center justify-between gap-2 mb-2 px-1">
                    <h3 class="font-bold font-serif text-base truncate min-w-0">${t.menuTitle}</h3>
                    <button onclick="window.app.closeModal()" class="p-1.5 rounded-full shrink-0 hover:bg-black/10">
                        <i data-lucide="x" class="w-4 h-4"></i>
                    </button>
                </div>
                <div class="space-y-1">
                    <button onclick="window.app.handleDriveSync()" class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-left min-w-0 ${row}">
                        <i data-lucide="cloud" class="w-4 h-4 shrink-0 text-indigo-500"></i>
                        <span class="min-w-0 break-words leading-snug">${t.menuDrive}</span>
                    </button>
                    <button onclick="window.app.exportLocalData()" class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-left min-w-0 ${row}">
                        <i data-lucide="download" class="w-4 h-4 shrink-0 text-amber-500"></i>
                        <span class="min-w-0 break-words leading-snug">${t.menuExport}</span>
                    </button>
                    <button onclick="window.app.exportMarkdownData()" class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-left min-w-0 ${row}">
                        <i data-lucide="file-text" class="w-4 h-4 shrink-0 text-emerald-500"></i>
                        <span class="min-w-0 break-words leading-snug">${t.menuExportMd}</span>
                    </button>
                    <button onclick="window.app.triggerImport()" class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-left min-w-0 ${row}">
                        <i data-lucide="upload" class="w-4 h-4 shrink-0 text-sky-500"></i>
                        <span class="min-w-0 break-words leading-snug">${t.menuImport}</span>
                    </button>
                    <button onclick="window.app.openVoiceModal()" class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-left min-w-0 ${row}">
                        <i data-lucide="mic" class="w-4 h-4 shrink-0 text-rose-500"></i>
                        <span class="min-w-0 break-words leading-snug">${t.menuVoice}</span>
                    </button>
                    <button onclick="window.app.openLockModal()" class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-left min-w-0 ${row}">
                        <i data-lucide="shield-check" class="w-4 h-4 shrink-0 text-teal-500"></i>
                        <span class="min-w-0 break-words leading-snug">${t.menuLock}</span>
                    </button>
                    <button onclick="window.app.openWeeklyModal()" class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-left min-w-0 ${row}">
                        <i data-lucide="bar-chart-3" class="w-4 h-4 shrink-0 text-amber-500"></i>
                        <span class="min-w-0 break-words leading-snug">${t.weeklyBtn}</span>
                    </button>
                    <button onclick="window.app.closeModal(); window.app.openOnboarding();" class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-left min-w-0 ${row}">
                        <i data-lucide="play-circle" class="w-4 h-4 shrink-0 text-sky-500"></i>
                        <span class="min-w-0 break-words leading-snug">${t.menuGuide}</span>
                    </button>
                    <div class="border-t my-1.5 ${dark ? 'border-stone-800' : 'border-stone-200'}"></div>
                    <button onclick="window.app.openDonateModal()" class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-left min-w-0 ${row}">
                        <i data-lucide="heart" class="w-4 h-4 shrink-0 text-rose-500"></i>
                        <span class="min-w-0 break-words leading-snug">${t.menuDonate}</span>
                    </button>
                </div>
            </div>
        </div>`;
        createIcons({ icons });
    }

    openVoiceModal() {
        if (!this.modalRoot) return;
        this.voiceModalOpen = true;
        const dark = store.state.isDarkMode;
        const panel = dark ? 'bg-stone-900 border-stone-800 text-stone-100' : 'bg-white border-stone-200 text-stone-800';

        this.modalRoot.innerHTML = `
        <div class="fixed inset-0 z-[110] bg-stone-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4" onclick="if(event.target===this) window.app.closeModal()">
            <div id="voice-modal-body" class="w-full max-w-sm max-h-[88dvh] overflow-y-auto rounded-2xl border shadow-2xl p-5 fade-in ${panel}"></div>
        </div>`;
        this.renderVoiceModalBody(VoiceService.getStatus());
    }

    renderVoiceModalBody(status) {
        const body = document.getElementById('voice-modal-body');
        if (!body) return;
        const t = getText(store.state.language);
        const dark = store.state.isDarkMode;
        const card = dark ? 'bg-stone-950 border-stone-800' : 'bg-[#FAF9F6] border-stone-200';
        const optionCls = (active) => active
            ? (dark ? 'border-sky-500 bg-sky-900/30 text-sky-200' : 'border-sky-500 bg-sky-50 text-sky-900')
            : (dark ? 'border-stone-800 hover:bg-stone-800/70 text-stone-300' : 'border-stone-200 hover:bg-stone-50 text-stone-700');
        const downloaded = Array.isArray(status.downloadedLangs) ? status.downloadedLangs : [];
        const busy = Boolean(status.downloadingLang);

        const langCards = [
            ['es', t.voiceLangEsLabel, t.voiceLangEsHint],
            ['en', t.voiceLangEnLabel, t.voiceLangEnHint]
        ].map(([langKey, label, hint]) => {
            const installed = downloaded.includes(langKey);
            const isDownloading = status.downloadingLang === langKey;
            const badgeCls = installed
                ? (dark ? 'bg-emerald-900/40 text-emerald-300' : 'bg-emerald-100 text-emerald-800')
                : (dark ? 'bg-stone-800 text-stone-400' : 'bg-stone-200 text-stone-600');
            const borderCls = installed
                ? (dark ? 'border-emerald-800/80 bg-emerald-950/20' : 'border-emerald-300 bg-emerald-50/50')
                : (dark ? 'border-stone-800 bg-stone-900/60' : 'border-stone-200 bg-white');

            return `
                <div class="rounded-xl border p-3 space-y-2 ${borderCls}">
                    <div class="flex items-start justify-between gap-2">
                        <div class="min-w-0">
                            <div class="text-xs font-bold break-words">${label}</div>
                            <div class="text-[11px] opacity-70 leading-snug mt-0.5 break-words">${hint}</div>
                        </div>
                        <span class="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full ${badgeCls}">
                            ${installed ? t.voiceModelReady : t.voiceModelNotDownloaded}
                        </span>
                    </div>
                    ${isDownloading ? `
                        <div class="space-y-1">
                            <div class="text-[11px] font-semibold text-emerald-500">${t.voiceModelDownloading(status.downloadProgress || 0)}</div>
                            <div class="h-2 rounded-full overflow-hidden ${dark ? 'bg-stone-800' : 'bg-stone-200'}">
                                <div class="h-full rounded-full bg-emerald-500 transition-all duration-300" style="width: ${status.downloadProgress || 0}%"></div>
                            </div>
                        </div>
                    ` : installed ? `
                        <button onclick="window.app.deleteTinyAsrModel('${langKey}')" ${busy ? 'disabled' : ''}
                            class="w-full py-2 px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 text-rose-500 disabled:opacity-50 ${dark ? 'border-rose-900/60 hover:bg-rose-950/40' : 'border-rose-200 hover:bg-rose-50'}">
                            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i> ${t.voiceModelDeleteBtn}
                        </button>
                    ` : `
                        <button onclick="window.app.downloadTinyAsrModel('${langKey}')" ${busy ? 'disabled' : ''}
                            class="w-full py-2 px-3 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-50">
                            <i data-lucide="download" class="w-3.5 h-3.5"></i> ${t.voiceModelDownloadBtn}
                        </button>
                    `}
                </div>
            `;
        }).join('');

        body.innerHTML = `
            <div class="flex items-center justify-between gap-2 mb-2">
                <h3 class="font-bold font-serif text-lg flex items-center gap-2 min-w-0">
                    <i data-lucide="mic" class="w-4 h-4 shrink-0 text-rose-500"></i>
                    <span class="truncate">${t.voiceModalTitle}</span>
                </h3>
                <button onclick="window.app.closeModal()" aria-label="${t.menuClose}" class="p-1.5 rounded-full shrink-0 hover:bg-black/10">
                    <i data-lucide="x" class="w-4 h-4"></i>
                </button>
            </div>
            <p class="text-xs opacity-75 leading-relaxed mb-4 break-words">${t.voiceModalSub}</p>

            <div class="mb-4">
                <div class="text-[11px] font-bold uppercase tracking-wider opacity-60 mb-2">${t.voiceEngineLabel}</div>
                <div class="space-y-1.5">
                    ${[
                        ['auto', t.voiceEngineAuto],
                        ['tinyasr', t.voiceEngineTinyAsr],
                        ['native', t.voiceEngineNative]
                    ].map(([val, label]) => `
                        <button onclick="window.app.setVoiceEngine('${val}')"
                            class="w-full px-3 py-2 rounded-xl border text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${optionCls(status.enginePref === val)}">
                            <span class="min-w-0 break-words">${label}</span>
                            ${status.enginePref === val ? '<i data-lucide="check" class="w-4 h-4 shrink-0"></i>' : ''}
                        </button>
                    `).join('')}
                </div>
            </div>

            <div class="rounded-2xl border p-3.5 space-y-2.5 ${card}">
                <div class="min-w-0">
                    <div class="text-xs font-bold break-words">${t.voiceModelTitle}</div>
                    <p class="text-[11px] opacity-70 leading-snug mt-0.5 break-words">${t.voiceModelDesc}</p>
                    <p class="text-[11px] font-medium leading-snug mt-1.5 flex items-start gap-1.5 ${dark ? 'text-emerald-300/90' : 'text-emerald-700'}">
                        <i data-lucide="sparkles" class="w-3.5 h-3.5 shrink-0 mt-0.5"></i>
                        <span class="break-words">${t.voicePackIncluded}</span>
                    </p>
                </div>

                <div class="space-y-2">${langCards}</div>
            </div>
        `;
        createIcons({ icons });
    }

    openConfirmLeave() {
        if (!this.modalRoot) return;
        const t = getText(store.state.language);
        const dark = store.state.isDarkMode;
        const panel = dark ? 'bg-stone-900 border-stone-800 text-stone-100' : 'bg-white border-stone-200 text-stone-800';

        this.modalRoot.innerHTML = `
        <div class="fixed inset-0 z-[110] bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4" onclick="if(event.target===this) window.app.closeModal()">
            <div class="w-full max-w-sm max-h-[88dvh] overflow-y-auto rounded-2xl border shadow-2xl p-5 sm:p-6 text-center fade-in ${panel}">
                <h3 class="font-bold font-serif text-lg mb-2 break-words">${t.confirmLeaveTitle}</h3>
                <p class="text-xs sm:text-sm opacity-75 mb-5 leading-relaxed break-words">${t.confirmLeaveDesc}</p>
                <div class="flex flex-col-reverse sm:flex-row gap-2">
                    <button onclick="window.app.closeModal()"
                        class="flex-1 py-2.5 px-3 rounded-xl border text-sm font-semibold break-words ${dark ? 'border-stone-700 hover:bg-stone-800' : 'border-stone-300 hover:bg-stone-50'}">
                        ${t.confirmCancel}
                    </button>
                    <button onclick="window.app.goHome()"
                        class="flex-1 py-2.5 px-3 rounded-xl text-sm font-bold bg-rose-600 hover:bg-rose-500 text-white break-words">
                        ${t.confirmAccept}
                    </button>
                </div>
            </div>
        </div>`;
    }

    openDonateModal() {
        if (!this.modalRoot) return;
        const t = getText(store.state.language);
        const dark = store.state.isDarkMode;
        const panel = dark ? 'bg-stone-900 border-stone-800 text-stone-100' : 'bg-white border-stone-200 text-stone-800';

        this.modalRoot.innerHTML = `
        <div class="fixed inset-0 z-[110] bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4" onclick="if(event.target===this) window.app.closeModal()">
            <div class="w-full max-w-sm max-h-[88dvh] overflow-y-auto rounded-2xl border shadow-2xl p-5 sm:p-6 text-center relative fade-in ${panel}">
                <button onclick="window.app.closeModal()" aria-label="${t.menuClose}" class="absolute top-3 right-3 p-1.5 rounded-full opacity-60 hover:opacity-100 hover:bg-black/10">
                    <i data-lucide="x" class="w-4 h-4"></i>
                </button>
                <div class="w-14 h-14 bg-rose-500/15 rounded-full flex items-center justify-center mx-auto mb-3 text-rose-500">
                    <i data-lucide="coffee" class="w-7 h-7"></i>
                </div>
                <h3 class="text-xl font-bold font-serif mb-2 px-4 break-words">${t.donateTitle}</h3>
                <p class="text-xs sm:text-sm opacity-75 mb-5 leading-relaxed break-words">
                    ${t.donateBody}
                    <span class="block mt-1.5">${t.donateSub}</span>
                </p>
                <a href="https://ko-fi.com/brauliofv" target="_blank" rel="noopener noreferrer"
                    class="flex items-center justify-center gap-2 w-full py-3 px-4 rounded-xl font-bold text-sm text-white bg-[#FF5E5B] hover:bg-[#ff4642] shadow-md transition-colors break-words">
                    <i data-lucide="heart" class="w-4 h-4 shrink-0 fill-white"></i>
                    <span>${t.donateCta}</span>
                </a>
                <div class="mt-3 text-[11px] opacity-55 break-words">${t.donateFoot}</div>
            </div>
        </div>`;
        createIcons({ icons });
    }

    // ---------- Optional Local Privacy Lock (PIN + Biometric WebAuthn) ----------
    lockNow() {
        if (!LockService.isEnabled()) return;
        this.stopOnboardingAutoPlay();
        VoiceService.cancel();
        this.closeModal();
        this.isLocked = true;
        this.lockPinBuffer = '';
        this.lockError = '';
        this.renderLockScreen();
    }

    unlockApp() {
        this.isLocked = false;
        this.lockPinBuffer = '';
        this.lockError = '';
        if (this.lockRoot) this.lockRoot.innerHTML = '';
        this.syncOnboardingAutoPlay(true);
    }

    async lockPressDigit(digit) {
        if (!this.isLocked || this.lockPinBuffer.length >= 4) return;
        this.lockError = '';
        this.lockPinBuffer += String(digit);
        this.renderLockScreen();

        if (this.lockPinBuffer.length === 4) {
            const ok = await LockService.verifyPin(this.lockPinBuffer);
            if (ok) {
                this.unlockApp();
            } else {
                const t = getText(store.state.language);
                this.lockPinBuffer = '';
                this.lockError = t.lockWrongPin;
                this.renderLockScreen(true);
            }
        }
    }

    lockBackspace() {
        if (!this.lockPinBuffer.length) return;
        this.lockPinBuffer = this.lockPinBuffer.slice(0, -1);
        this.lockError = '';
        this.renderLockScreen();
    }

    async lockTryBiometric() {
        const t = getText(store.state.language);
        try {
            const ok = await LockService.verifyBiometric();
            if (ok) this.unlockApp();
        } catch {
            this.lockError = t.lockBioError;
            this.renderLockScreen();
        }
    }

    renderLockScreen(shake = false) {
        if (!this.lockRoot) return;
        if (!this.isLocked) {
            this.lockRoot.innerHTML = '';
            return;
        }
        const t = getText(store.state.language);
        const dark = store.state.isDarkMode;
        const canBio = this.lockBioSupported && LockService.hasBiometric();
        const bg = dark ? 'bg-stone-950 text-stone-100' : 'bg-[#E7E5E4] text-stone-800';
        const keyCls = dark
            ? 'bg-stone-900 border-stone-800 text-stone-100 hover:bg-stone-800 active:scale-95'
            : 'bg-white border-stone-200 text-stone-800 hover:bg-stone-50 active:scale-95';

        const dots = [0, 1, 2, 3].map((i) => {
            const filled = i < this.lockPinBuffer.length;
            return `<span class="w-3.5 h-3.5 rounded-full border-2 transition-all ${filled
                ? 'bg-teal-500 border-teal-500 scale-110'
                : (dark ? 'border-stone-600' : 'border-stone-400')}"></span>`;
        }).join('');

        this.lockRoot.innerHTML = `
        <div class="fixed inset-0 z-[130] flex flex-col items-center justify-center px-6 py-8 select-none ${bg}">
            <div class="w-14 h-14 rounded-2xl bg-teal-600 text-white shadow-lg flex items-center justify-center mb-4">
                <i data-lucide="shield-check" class="w-7 h-7"></i>
            </div>
            <h2 class="text-2xl font-bold font-serif mb-1 text-center">${t.lockScreenTitle}</h2>
            <p class="text-xs opacity-70 mb-6 text-center max-w-xs">${t.lockScreenSub}</p>

            <div class="flex items-center gap-4 mb-2 ${shake ? 'anim-shake' : ''}">${dots}</div>
            <p class="text-xs text-rose-500 font-semibold min-h-[18px] mb-5 text-center">${this._escapeInline(this.lockError)}</p>

            <div class="grid grid-cols-3 gap-3 w-full max-w-[260px]">
                ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `
                    <button type="button" onclick="window.app.lockPressDigit('${d}')"
                        class="h-14 rounded-2xl border text-xl font-bold shadow-sm transition-all ${keyCls}">${d}</button>
                `).join('')}
                ${canBio ? `
                    <button type="button" onclick="window.app.lockTryBiometric()" aria-label="${t.lockUseBio}"
                        class="h-14 rounded-2xl border text-teal-500 flex items-center justify-center shadow-sm transition-all ${keyCls}">
                        <i data-lucide="fingerprint" class="w-6 h-6"></i>
                    </button>
                ` : '<div></div>'}
                <button type="button" onclick="window.app.lockPressDigit('0')"
                    class="h-14 rounded-2xl border text-xl font-bold shadow-sm transition-all ${keyCls}">0</button>
                <button type="button" onclick="window.app.lockBackspace()" aria-label="Backspace"
                    class="h-14 rounded-2xl border flex items-center justify-center shadow-sm transition-all ${keyCls}">
                    <i data-lucide="delete" class="w-5 h-5"></i>
                </button>
            </div>
        </div>`;
        createIcons({ icons });
    }

    async openLockModal() {
        if (!this.modalRoot) return;
        this.voiceModalOpen = false;
        this.stopOnboardingAutoPlay();
        this.lockBioSupported = await LockService.isBiometricSupported();
        const dark = store.state.isDarkMode;
        const panel = dark ? 'bg-stone-900 border-stone-800 text-stone-100' : 'bg-white border-stone-200 text-stone-800';

        this.modalRoot.innerHTML = `
        <div class="fixed inset-0 z-[110] bg-stone-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4" onclick="if(event.target===this) window.app.closeModal()">
            <div id="lock-modal-body" class="w-full max-w-sm max-h-[88dvh] overflow-y-auto rounded-2xl border shadow-2xl p-5 fade-in ${panel}"></div>
        </div>`;
        this.renderLockModalBody();
    }

    renderLockModalBody() {
        const body = document.getElementById('lock-modal-body');
        if (!body) return;
        const t = getText(store.state.language);
        const dark = store.state.isDarkMode;
        const enabled = LockService.isEnabled();
        const hasBio = LockService.hasBiometric();
        const card = dark ? 'bg-stone-950 border-stone-800' : 'bg-[#FAF9F6] border-stone-200';
        const inputCls = dark
            ? 'bg-stone-900 border-stone-700 text-stone-100 placeholder-stone-500'
            : 'bg-white border-stone-300 text-stone-800 placeholder-stone-400';

        body.innerHTML = `
            <div class="flex items-center justify-between gap-2 mb-2">
                <h3 class="font-bold font-serif text-lg flex items-center gap-2 min-w-0">
                    <i data-lucide="shield-check" class="w-4 h-4 shrink-0 text-teal-500"></i>
                    <span class="truncate">${t.lockModalTitle}</span>
                </h3>
                <button onclick="window.app.closeModal()" aria-label="${t.menuClose}" class="p-1.5 rounded-full shrink-0 hover:bg-black/10">
                    <i data-lucide="x" class="w-4 h-4"></i>
                </button>
            </div>
            <p class="text-xs opacity-75 leading-relaxed mb-4 break-words">${t.lockModalSub}</p>

            <div class="rounded-2xl border p-3.5 space-y-2.5 mb-3 ${card}">
                <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-bold">${t.lockPinLabel}</span>
                    <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${enabled
                        ? (dark ? 'bg-teal-900/40 text-teal-300' : 'bg-teal-100 text-teal-800')
                        : (dark ? 'bg-stone-800 text-stone-400' : 'bg-stone-200 text-stone-600')}">
                        ${enabled ? t.lockStatusOn : t.lockStatusOff}
                    </span>
                </div>
                <div class="grid grid-cols-2 gap-2">
                    <input id="lock-pin-input" type="password" inputmode="numeric" maxlength="4" pattern="[0-9]*"
                        placeholder="${t.lockPinPlaceholder}"
                        class="w-full px-3 py-2 rounded-xl border text-sm text-center tracking-[0.25em] font-mono outline-none focus:border-teal-500 ${inputCls}">
                    <input id="lock-pin-confirm" type="password" inputmode="numeric" maxlength="4" pattern="[0-9]*"
                        placeholder="${t.lockPinConfirmPlaceholder}"
                        class="w-full px-3 py-2 rounded-xl border text-sm text-center tracking-[0.25em] font-mono outline-none focus:border-teal-500 ${inputCls}">
                </div>
                <button onclick="window.app.saveNewPin()"
                    class="w-full py-2.5 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-500 text-white shadow-sm">
                    ${enabled ? t.lockChangePin : t.lockSavePin}
                </button>
            </div>

            ${enabled ? `
            <div class="rounded-2xl border p-3.5 space-y-2.5 mb-3 ${card}">
                <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                        <div class="text-xs font-bold flex items-center gap-1.5">
                            <i data-lucide="fingerprint" class="w-4 h-4 text-teal-500 shrink-0"></i>
                            <span>${t.lockBioTitle}</span>
                        </div>
                        <p class="text-[11px] opacity-70 leading-snug mt-0.5 break-words">${this.lockBioSupported ? t.lockBioDesc : t.lockBioUnsupported}</p>
                    </div>
                    ${hasBio ? `<span class="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full ${dark ? 'bg-emerald-900/40 text-emerald-300' : 'bg-emerald-100 text-emerald-800'}">${t.lockBioReady}</span>` : ''}
                </div>
                ${this.lockBioSupported ? `
                    <button onclick="window.app.toggleBiometricLock()"
                        class="w-full py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${hasBio
                            ? (dark ? 'border-rose-900/60 text-rose-400 hover:bg-rose-950/30' : 'border-rose-200 text-rose-600 hover:bg-rose-50')
                            : (dark ? 'border-teal-700 text-teal-300 hover:bg-teal-950/40' : 'border-teal-300 text-teal-800 hover:bg-teal-50')}">
                        <i data-lucide="fingerprint" class="w-3.5 h-3.5"></i>
                        ${hasBio ? t.lockBioRemove : t.lockBioEnable}
                    </button>
                ` : ''}
            </div>

            <div class="grid grid-cols-2 gap-2">
                <button onclick="window.app.lockNow()"
                    class="py-2.5 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${dark ? 'border-stone-700 hover:bg-stone-800' : 'border-stone-300 hover:bg-stone-50'}">
                    <i data-lucide="lock" class="w-3.5 h-3.5"></i>
                    ${t.lockNowBtn}
                </button>
                <button onclick="window.app.disableAppLock()"
                    class="py-2.5 px-3 rounded-xl border text-xs font-semibold text-rose-500 ${dark ? 'border-rose-900/60 hover:bg-rose-950/30' : 'border-rose-200 hover:bg-rose-50'}">
                    ${t.lockDisableBtn}
                </button>
            </div>
            ` : ''}
        `;
        createIcons({ icons });
    }

    async saveNewPin() {
        const t = getText(store.state.language);
        const pin = (document.getElementById('lock-pin-input')?.value || '').trim();
        const confirm = (document.getElementById('lock-pin-confirm')?.value || '').trim();
        if (!/^\d{4}$/.test(pin)) {
            this.showToast(t.lockPinInvalid, 'warning');
            return;
        }
        if (pin !== confirm) {
            this.showToast(t.lockPinMismatch, 'warning');
            return;
        }
        await LockService.setPin(pin);
        this.showToast(t.lockPinSaved, 'success');
        this.renderLockModalBody();
    }

    disableAppLock() {
        const t = getText(store.state.language);
        LockService.disable();
        this.isLocked = false;
        if (this.lockRoot) this.lockRoot.innerHTML = '';
        this.showToast(t.lockPinDisabled, 'info');
        this.renderLockModalBody();
    }

    async toggleBiometricLock() {
        const t = getText(store.state.language);
        if (LockService.hasBiometric()) {
            LockService.removeBiometric();
            this.showToast(t.lockBioRemoved, 'info');
            this.renderLockModalBody();
            return;
        }
        try {
            await LockService.enrollBiometric();
            this.showToast(t.lockBioEnabled, 'success');
            this.renderLockModalBody();
        } catch (err) {
            console.warn('Biometric enroll error:', err);
            this.showToast(t.lockBioError, 'warning');
        }
    }

    render(state) {
        if (!this.root) return;
        this.root.innerHTML = Render.shell(state);
        const timerEl = document.getElementById('timer-display');
        if (timerEl && state.timerInterval) {
            timerEl.innerText = formatTime(state.timer);
            timerEl.classList.toggle('text-red-500', state.timer <= 10 && state.timer > 0);
            timerEl.classList.toggle('animate-pulse', state.timer <= 10);
        }
        createIcons({ icons });
    }
}

window.app = new App();