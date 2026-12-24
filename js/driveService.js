// js/driveService.js
// Mobile-safe Google Drive Sync using GIS token client + direct Drive REST v3 fetch
// (Avoids fragile gapi.load('client') race conditions on smartphones & handles JSON v1/v2 payloads)
import { GOOGLE_CLIENT_ID } from './constants.js';

const SCOPES = 'https://www.googleapis.com/auth/drive.file';
const FILENAME = 'neurolog_backup.json';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

let tokenClient = null;
let cachedAccessToken = null;
let tokenExpiresAt = 0;

const waitForGoogleGis = (timeoutMs = 8000) =>
    new Promise((resolve, reject) => {
        if (typeof window !== 'undefined' && window.google?.accounts?.oauth2) {
            resolve(window.google.accounts.oauth2);
            return;
        }

        const existing = document.querySelector(`script[src="${GIS_SRC}"]`);
        if (!existing) {
            const script = document.createElement('script');
            script.src = GIS_SRC;
            script.async = true;
            script.defer = true;
            document.head.appendChild(script);
        }

        const started = Date.now();
        const interval = setInterval(() => {
            if (window.google?.accounts?.oauth2) {
                clearInterval(interval);
                resolve(window.google.accounts.oauth2);
            } else if (Date.now() - started >= timeoutMs) {
                clearInterval(interval);
                reject(new Error('SCRIPT_NOT_LOADED'));
            }
        }, 150);
    });

const ensureTokenClient = async () => {
    if (!GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID.includes('TU_CLIENT_ID')) {
        throw new Error('NO_CLIENT_ID');
    }
    const oauth2 = await waitForGoogleGis();
    if (!tokenClient) {
        tokenClient = oauth2.initTokenClient({
            client_id: GOOGLE_CLIENT_ID,
            scope: SCOPES,
            callback: () => {}
        });
    }
    return tokenClient;
};

const extractEntries = (raw) => {
    if (!raw) return [];
    let parsed = raw;
    if (typeof raw === 'string') {
        try {
            parsed = JSON.parse(raw);
        } catch {
            return [];
        }
    }
    if (Array.isArray(parsed)) return parsed.filter((i) => i && i.id);
    if (parsed && Array.isArray(parsed.entries)) return parsed.entries.filter((i) => i && i.id);
    return [];
};

const driveFetchJson = async (url, token, options = {}) => {
    const res = await fetch(url, {
        ...options,
        headers: {
            Authorization: `Bearer ${token}`,
            ...(options.headers || {})
        }
    });
    if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
            const errJson = await res.json();
            if (errJson?.error?.message) msg = `${errJson.error.message} (${res.status})`;
        } catch {}
        const err = new Error(msg);
        err.status = res.status;
        throw err;
    }
    const text = await res.text();
    if (!text) return null;
    try {
        return JSON.parse(text);
    } catch {
        return text;
    }
};

export const DriveService = {
    init: (callback) => {
        if (!GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID.includes('TU_CLIENT_ID')) {
            console.warn('Google Drive: Client ID no configurado.');
            return;
        }
        ensureTokenClient()
            .then(() => callback?.(true))
            .catch(() => callback?.(false));
    },

    signIn: async () => {
        // Reuse valid in-memory token so smartphones don't have to re-open a popup unnecessarily
        if (cachedAccessToken && Date.now() < tokenExpiresAt - 60000) {
            return { access_token: cachedAccessToken };
        }

        const client = await ensureTokenClient();

        return new Promise((resolve, reject) => {
            client.callback = (resp) => {
                if (!resp || resp.error) {
                    const code = resp?.error || 'auth_failed';
                    const err = new Error(resp?.error_description || code);
                    err.code = code;
                    reject(err);
                    return;
                }
                cachedAccessToken = resp.access_token;
                const expiresSec = Number(resp.expires_in) || 3500;
                tokenExpiresAt = Date.now() + expiresSec * 1000;
                resolve(resp);
            };
            client.error_callback = (errObj) => {
                const code = errObj?.type || 'popup_error';
                const err = new Error(errObj?.message || code);
                err.code = code;
                reject(err);
            };

            try {
                // Use empty prompt after first grant or select_account instead of forcing heavy consent popup on mobile
                client.requestAccessToken({ prompt: cachedAccessToken ? '' : 'select_account' });
            } catch (err) {
                reject(err);
            }
        });
    },

    sync: async (localHistory) => {
        const token = cachedAccessToken;
        if (!token) throw new Error('NO_TOKEN');

        try {
            // 1. Search existing backup file via direct Drive REST v3
            const q = encodeURIComponent(`name = '${FILENAME}' and trashed = false`);
            const listData = await driveFetchJson(
                `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive`,
                token
            );
            const files = Array.isArray(listData?.files) ? listData.files : [];
            const fileId = files.length > 0 ? files[0].id : null;

            // 2. Read cloud data (supports legacy JSON array AND enriched v2 object)
            let cloudData = [];
            if (fileId) {
                const rawCloud = await driveFetchJson(
                    `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
                    token
                );
                cloudData = extractEntries(rawCloud);
            }

            // 3. Merge by entry ID
            const mergedMap = new Map();
            cloudData.forEach((item) => mergedMap.set(item.id, item));
            localHistory.forEach((item) => mergedMap.set(item.id, { ...item, synced: true }));
            const mergedArray = Array.from(mergedMap.values()).sort((a, b) => b.timestamp - a.timestamp);

            // 4. Upload enriched JSON v2 payload (same format as local JSON export)
            const payload = {
                app: 'NeuroLog',
                version: 2,
                exportedAt: new Date().toISOString(),
                entries: mergedArray
            };
            const file = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const metadata = { name: FILENAME, mimeType: 'application/json' };
            const form = new FormData();
            form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
            form.append('file', file);

            const url = fileId
                ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart`
                : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
            const method = fileId ? 'PATCH' : 'POST';

            const uploadRes = await fetch(url, {
                method,
                headers: { Authorization: `Bearer ${token}` },
                body: form
            });

            if (!uploadRes.ok) {
                let msg = `HTTP ${uploadRes.status}`;
                try {
                    const errJson = await uploadRes.json();
                    if (errJson?.error?.message) msg = `${errJson.error.message} (${uploadRes.status})`;
                } catch {}
                const err = new Error(msg);
                err.status = uploadRes.status;
                throw err;
            }

            return mergedArray;
        } catch (error) {
            if (error?.status === 401 || error?.status === 403) {
                cachedAccessToken = null;
                tokenExpiresAt = 0;
            }
            console.error('Error en Sync:', error);
            throw error;
        }
    }
};