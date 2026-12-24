// js/lockService.js
// 100% local optional privacy lock: salted SHA-256 4-digit PIN + WebAuthn platform biometric (fingerprint / Face ID)

const PIN_KEY = 'neurolog_lock_pin_v1';
const BIO_CRED_KEY = 'neurolog_lock_bio_cred_v1';
const BG_TIME_KEY = 'neurolog_lock_bg_ts_v1';

export const LOCK_BG_GRACE_MS = 30000;

const bytesToHex = (buf) =>
    Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

const bytesToBase64Url = (buf) => {
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

const base64UrlToBytes = (str) => {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(str.length / 4) * 4, '=');
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
};

const randomBytes = (len = 16) => {
    const arr = new Uint8Array(len);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        crypto.getRandomValues(arr);
    } else {
        for (let i = 0; i < len; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return arr;
};

const hashPinWithSalt = async (saltHex, pin) => {
    const input = new TextEncoder().encode(`${saltHex}:${pin}`);
    if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) {
        const digest = await crypto.subtle.digest('SHA-256', input);
        return bytesToHex(digest);
    }
    // Lightweight deterministic fallback only for non-WebCrypto test environments
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) {
        h ^= input[i];
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
};

export const LockService = {
    isEnabled() {
        try {
            return Boolean(localStorage.getItem(PIN_KEY));
        } catch {
            return false;
        }
    },

    async setPin(pin) {
        const clean = String(pin || '').trim();
        if (!/^\d{4}$/.test(clean)) throw new Error('INVALID_PIN');
        const saltHex = bytesToHex(randomBytes(16));
        const hashHex = await hashPinWithSalt(saltHex, clean);
        localStorage.setItem(PIN_KEY, `${saltHex}:${hashHex}`);
        return true;
    },

    async verifyPin(pin) {
        const stored = localStorage.getItem(PIN_KEY) || '';
        const sep = stored.indexOf(':');
        if (sep === -1) return false;
        const saltHex = stored.slice(0, sep);
        const expected = stored.slice(sep + 1);
        const actual = await hashPinWithSalt(saltHex, String(pin || '').trim());
        return actual === expected;
    },

    disable() {
        try {
            localStorage.removeItem(PIN_KEY);
            localStorage.removeItem(BIO_CRED_KEY);
            localStorage.removeItem(BG_TIME_KEY);
        } catch {}
    },

    hasBiometric() {
        try {
            return Boolean(localStorage.getItem(BIO_CRED_KEY));
        } catch {
            return false;
        }
    },

    async isBiometricSupported() {
        try {
            if (
                typeof window === 'undefined' ||
                !window.PublicKeyCredential ||
                !navigator.credentials ||
                typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function'
            ) {
                return false;
            }
            return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        } catch {
            return false;
        }
    },

    async enrollBiometric() {
        if (!this.isEnabled()) throw new Error('PIN_REQUIRED');
        const supported = await this.isBiometricSupported();
        if (!supported) throw new Error('BIO_UNSUPPORTED');

        const userId = randomBytes(16);
        const credential = await navigator.credentials.create({
            publicKey: {
                challenge: randomBytes(32),
                rp: { name: 'NeuroLog' },
                user: {
                    id: userId,
                    name: 'neurolog-local-user',
                    displayName: 'NeuroLog'
                },
                pubKeyCredParams: [
                    { type: 'public-key', alg: -7 }, // ES256
                    { type: 'public-key', alg: -257 } // RS256
                ],
                authenticatorSelection: {
                    authenticatorAttachment: 'platform',
                    userVerification: 'required',
                    residentKey: 'preferred'
                },
                timeout: 60000
            }
        });

        if (!credential || !credential.rawId) throw new Error('BIO_CANCELLED');
        const credId = bytesToBase64Url(credential.rawId);
        localStorage.setItem(BIO_CRED_KEY, credId);
        return true;
    },

    async verifyBiometric() {
        const credId = localStorage.getItem(BIO_CRED_KEY);
        if (!credId) return false;
        const assertion = await navigator.credentials.get({
            publicKey: {
                challenge: randomBytes(32),
                allowCredentials: [
                    {
                        id: base64UrlToBytes(credId),
                        type: 'public-key'
                    }
                ],
                userVerification: 'required',
                timeout: 60000
            }
        });
        return Boolean(assertion && assertion.rawId);
    },

    removeBiometric() {
        try {
            localStorage.removeItem(BIO_CRED_KEY);
        } catch {}
    },

    markBackgrounded() {
        try {
            localStorage.setItem(BG_TIME_KEY, String(Date.now()));
        } catch {}
    },

    shouldRelockFromBackground() {
        if (!this.isEnabled()) return false;
        try {
            const raw = Number(localStorage.getItem(BG_TIME_KEY) || 0);
            localStorage.removeItem(BG_TIME_KEY);
            if (!raw) return false;
            return Date.now() - raw >= LOCK_BG_GRACE_MS;
        } catch {
            return false;
        }
    }
};
