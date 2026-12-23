// js/backup.js
// Dual Backup Engine: Enriched JSON + Human-Readable Markdown with YAML Frontmatter
import { QUESTION_BANK } from './questions.js';
import { getText } from './i18n.js';

const SECTION_KEYS = ['morning', 'midMorning', 'afternoon', 'midAfternoon', 'spatial', 'anecdote'];
const ENTRY_MARKER = '<!-- neurolog-entry -->';

const findPrompt = (id, mode, category) => {
    const pool = QUESTION_BANK[mode === 'MORNING' ? 'MORNING' : 'EVENING'] || [];
    if (id) {
        const exact = pool.find((q) => q.id === id);
        if (exact) return exact;
    }
    return null;
};

/**
 * Returns a clean copy of an entry enriched with both prompt IDs (`promptsUsed`)
 * and full bilingual prompt texts (`promptTexts`) so backups remain readable
 * forever even if question pools change later.
 */
export const enrichEntry = (entry) => {
    const copy = { ...entry };
    const mode = copy.sessionType === 'MORNING' ? 'MORNING' : 'EVENING';
    const promptsUsed = { ...(copy.promptsUsed || {}) };
    const promptTexts = { ...(copy.promptTexts || {}) };

    SECTION_KEYS.forEach((key) => {
        if (!promptTexts[key] && promptsUsed[key]) {
            const found = findPrompt(promptsUsed[key], mode, key);
            if (found) {
                promptTexts[key] = { es: found.text.es, en: found.text.en };
            }
        }
    });

    copy.format = copy.format === 'PAPER' ? 'PAPER' : 'APP';
    copy.promptsUsed = promptsUsed;
    copy.promptTexts = promptTexts;
    copy.memoryScore = Number.isFinite(copy.memoryScore) ? copy.memoryScore : 0;
    copy.maxScore = Number.isFinite(copy.maxScore) && copy.maxScore > 0 ? copy.maxScore : 5;
    copy.synced = Boolean(copy.synced);
    return copy;
};

export const enrichHistory = (history = []) =>
    Array.isArray(history) ? history.map(enrichEntry) : [];

// ---------- JSON Backup ----------
export const serializeJsonBackup = (history = []) => {
    const payload = {
        app: 'NeuroLog',
        version: 2,
        exportedAt: new Date().toISOString(),
        entries: enrichHistory(history)
    };
    return JSON.stringify(payload, null, 2);
};

// ---------- Markdown Backup (YAML Frontmatter + Readable Sections) ----------
const yamlStr = (val) => JSON.stringify(String(val ?? ''));

const formatBlockquote = (text) =>
    String(text)
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((line) => (line.length > 0 ? `> ${line}` : '>'))
        .join('\n');

const unquoteYaml = (raw) => {
    const v = raw.trim();
    if (v === 'true') return true;
    if (v === 'false') return false;
    if (v === 'null' || v === '') return '';
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    if (v.startsWith('"') && v.endsWith('"')) {
        try {
            return JSON.parse(v);
        } catch {
            return v.slice(1, -1);
        }
    }
    if (v.startsWith("'") && v.endsWith("'")) {
        return v.slice(1, -1).replace(/''/g, "'");
    }
    return v;
};

export const serializeMarkdownBackup = (history = [], lang = 'es') => {
    const t = getText(lang);
    const entries = enrichHistory(history);

    const header = [
        `# NeuroLog — ${lang === 'en' ? 'Memory Journal Backup' : 'Respaldo del Diario de Memoria'}`,
        '',
        `> ${lang === 'en'
            ? 'Human-readable backup. Each entry includes a YAML header so NeuroLog can re-import all technical details, dates, questions, and answers.'
            : 'Respaldo legible por personas. Cada entrada conserva una cabecera YAML para que NeuroLog pueda reimportar todos los datos técnicos, fechas, preguntas y respuestas.'}`,
        `> **${lang === 'en' ? 'Exported' : 'Exportado'}:** ${new Date().toISOString()} · **${lang === 'en' ? 'Sessions' : 'Sesiones'}:** ${entries.length}`,
        ''
    ].join('\n');

    if (entries.length === 0) return header;

    const blocks = entries.map((e) => {
        const isMorning = e.sessionType === 'MORNING';
        const isPaper = e.format === 'PAPER';
        const modeLabel = isMorning ? t.morningTitle : t.eveningTitle;
        const formatLabel = isPaper ? t.completedPaperBadge : t.completedAppBadge;
        const qLabel = lang === 'en' ? 'Question' : 'Pregunta';
        const tipLabel = lang === 'en' ? 'Tip' : 'Consejo';

        const fmLines = [
            '---',
            `id: ${yamlStr(e.id || '')}`,
            `timestamp: ${Number(e.timestamp) || 0}`,
            `date: ${yamlStr(e.date || '')}`,
            `sessionType: ${yamlStr(e.sessionType || 'EVENING')}`,
            `format: ${yamlStr(e.format || 'APP')}`,
            `memoryScore: ${Number(e.memoryScore) || 0}`,
            `maxScore: ${Number(e.maxScore) || 5}`,
            `synced: ${Boolean(e.synced)}`,
            `isReverse: ${Boolean(e.isReverse)}`,
            `activationId: ${yamlStr(e.activationId || '')}`,
            `mood: ${yamlStr(e.mood || '')}`,
            `freeRecallHits: ${Number(e.freeRecallHits) || 0}`,
            `freeRecallText: ${yamlStr(e.freeRecallText || '')}`,
            `orderCorrect: ${e.orderCorrect === true ? true : e.orderCorrect === false ? false : 'null'}`,
            `prospectiveCheck: ${yamlStr(e.prospectiveCheck || '')}`,
            `prospectiveIntention: ${yamlStr(e.prospectiveIntention || '')}`,
            `isFavorite: ${Boolean(e.isFavorite)}`,
            `richness: ${JSON.stringify(e.richness || null)}`,
            `tipTitle: ${yamlStr(e.tipTitle || '')}`,
            `tipDesc: ${yamlStr(e.tipDesc || '')}`,
            `feedback: ${yamlStr(e.feedback || '')}`,
            `promptsUsed: ${JSON.stringify(e.promptsUsed || {})}`,
            `promptTexts: ${JSON.stringify(e.promptTexts || {})}`,
            `answers: ${JSON.stringify(Object.fromEntries(SECTION_KEYS.map((k) => [k, e[k] || ''])))}`,
            '---'
        ];

        const bodyLines = [
            `## ${modeLabel} — ${e.date || new Date(e.timestamp).toLocaleDateString(t.locale)} (${formatLabel} · ${e.memoryScore}/${Number(e.maxScore) || 5})`,
            ''
        ];

        let wroteAnySection = false;
        SECTION_KEYS.forEach((key) => {
            const val = e[key] ? String(e[key]).trim() : '';
            const promptText = e.promptTexts?.[key]?.[lang] || e.promptTexts?.[key]?.es || e.promptTexts?.[key]?.en || '';
            if (!val && !promptText) return;
            if (isPaper && !val) return;
            if (!val) return;

            wroteAnySection = true;
            bodyLines.push(`### ${t.sectionLabels[key] || key}`);
            if (promptText) {
                bodyLines.push(`**${qLabel}:** ${promptText}`);
            }
            bodyLines.push(formatBlockquote(val));
            bodyLines.push('');
        });

        if (!wroteAnySection && isPaper) {
            bodyLines.push(`_${t.paperSessionLabel}_`);
            bodyLines.push('');
        }

        if (e.feedback || e.tipDesc) {
            bodyLines.push(`> **${tipLabel}:** ${e.feedback || `${e.tipTitle ? `${e.tipTitle} — ` : ''}${e.tipDesc}`}`);
            bodyLines.push('');
        }

        return `${ENTRY_MARKER}\n${fmLines.join('\n')}\n\n${bodyLines.join('\n').trim()}\n`;
    });

    return `${header}\n${blocks.join('\n')}`;
};

const parseFrontmatter = (block) => {
    const obj = {};
    const lines = block.replace(/\r\n/g, '\n').split('\n');
    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx === -1) continue;
        const key = trimmed.slice(0, colonIdx).trim();
        const rawVal = trimmed.slice(colonIdx + 1).trim();

        if (key === 'promptsUsed' || key === 'promptTexts' || key === 'answers' || key === 'richness') {
            try {
                obj[key] = JSON.parse(rawVal);
            } catch {
                obj[key] = key === 'richness' ? null : {};
            }
        } else {
            obj[key] = unquoteYaml(rawVal);
        }
    }
    return obj;
};

export const parseMarkdownBackup = (mdText) => {
    const text = String(mdText || '');
    const segments = text.includes(ENTRY_MARKER)
        ? text.split(ENTRY_MARKER).slice(1)
        : text.split(/\n(?=---\s*\nid:)/g).filter((s) => s.trim().startsWith('---'));

    const entries = [];

    segments.forEach((seg) => {
        const match = seg.trimStart().match(/^---\r?\n([\s\S]*?)\r?\n---/);
        if (!match) return;
        const meta = parseFrontmatter(match[1]);
        if (!meta.id) return;

        const answers = meta.answers && typeof meta.answers === 'object' ? meta.answers : {};
        const entry = {
            id: String(meta.id),
            timestamp: Number(meta.timestamp) || Date.now(),
            date: String(meta.date || ''),
            sessionType: meta.sessionType === 'MORNING' ? 'MORNING' : 'EVENING',
            format: meta.format === 'PAPER' ? 'PAPER' : 'APP',
            memoryScore: Number(meta.memoryScore) || 0,
            maxScore: Number(meta.maxScore) || 5,
            synced: Boolean(meta.synced),
            isReverse: Boolean(meta.isReverse),
            activationId: String(meta.activationId || ''),
            mood: String(meta.mood || ''),
            freeRecallHits: Number(meta.freeRecallHits) || 0,
            freeRecallText: String(meta.freeRecallText || ''),
            orderCorrect: meta.orderCorrect === true ? true : meta.orderCorrect === false ? false : null,
            prospectiveCheck: String(meta.prospectiveCheck || ''),
            prospectiveIntention: String(meta.prospectiveIntention || ''),
            isFavorite: Boolean(meta.isFavorite),
            richness: meta.richness && typeof meta.richness === 'object' ? meta.richness : null,
            tipTitle: String(meta.tipTitle || ''),
            tipDesc: String(meta.tipDesc || ''),
            feedback: String(meta.feedback || ''),
            promptsUsed: meta.promptsUsed && typeof meta.promptsUsed === 'object' ? meta.promptsUsed : {},
            promptTexts: meta.promptTexts && typeof meta.promptTexts === 'object' ? meta.promptTexts : {},
            morning: String(answers.morning || ''),
            midMorning: String(answers.midMorning || ''),
            afternoon: String(answers.afternoon || ''),
            midAfternoon: String(answers.midAfternoon || ''),
            spatial: String(answers.spatial || ''),
            anecdote: String(answers.anecdote || '')
        };
        entries.push(enrichEntry(entry));
    });

    return entries;
};

/**
 * Unified importer supporting:
 *  - NeuroLog enriched JSON (`{ version: 2, entries: [...] }`)
 *  - Legacy NeuroLog JSON array (`[...]`)
 *  - NeuroLog Markdown backup with YAML frontmatter (`.md` / `.markdown`)
 */
export const parseBackupContent = (rawText, filename = '') => {
    const trimmed = String(rawText || '').trim();
    const isMd = /\.(md|markdown)$/i.test(filename) || trimmed.startsWith('# NeuroLog') || trimmed.includes(ENTRY_MARKER);

    if (isMd) {
        const parsed = parseMarkdownBackup(trimmed);
        if (parsed.length === 0 && !trimmed.includes('---')) {
            throw new Error('INVALID_BACKUP');
        }
        return parsed;
    }

    const json = JSON.parse(trimmed);
    if (Array.isArray(json)) {
        return json.filter((item) => item && item.id).map(enrichEntry);
    }
    if (json && Array.isArray(json.entries)) {
        return json.entries.filter((item) => item && item.id).map(enrichEntry);
    }
    throw new Error('INVALID_BACKUP');
};
