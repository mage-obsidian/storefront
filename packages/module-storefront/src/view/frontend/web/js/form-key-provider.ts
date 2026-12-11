// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
/**
 * Ensures a `form_key` cookie exists and that every rendered `form_key` input
 * carries its value. Magento's RegisterFormKeyFromCookie plugin syncs this
 * cookie into the session form key on each request, so add-to-cart POSTs
 * validate even when the page HTML was served from full-page cache — where a
 * form key baked at render time would be stale and rejected as an expired
 * session. This is the modern (no-RequireJS) equivalent of
 * Magento_PageCache/js/form-key-provider, and the single source of truth the
 * cart flow reads its form key from.
 */
import { siteConfig, writeCookie } from 'mage-obsidian/runtime/cookies.ts';

const COOKIE = 'form_key';
const LENGTH = 16;
const CHARS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const INPUT_SELECTOR = 'input[name="form_key"]';
const DEFAULT_COOKIE_LIFETIME_SECONDS = 86400;

function lifetimeSeconds(): number {
    const configured = siteConfig()?.cookie.lifetime ?? 0;
    return configured > 0 ? configured : DEFAULT_COOKIE_LIFETIME_SECONDS;
}

function readCookie(): string {
    const match = typeof document !== 'undefined'
        ? document.cookie.match(/(?:^|;\s*)form_key=([^;]+)/)
        : null;
    return match ? decodeTolerantly(match[1]) : '';
}

function decodeTolerantly(raw: string): string {
    try {
        return decodeURIComponent(raw);
    } catch {
        return raw;
    }
}

function generate(): string {
    const buffer = new Uint32Array(LENGTH);
    if (window.crypto?.getRandomValues) {
        window.crypto.getRandomValues(buffer);
    }
    let key = '';
    for (let i = 0; i < LENGTH; i += 1) {
        const value = buffer[i] || Math.floor(Math.random() * CHARS.length);
        key += CHARS[value % CHARS.length];
    }
    return key;
}

/**
 * Return the current form key, creating the cookie if absent. Reads nothing from
 * the DOM, so markup rendered at any point can ask for the live value instead of
 * carrying one that was correct only when the page was cached.
 */
export function getFormKey(): string {
    const existing = readCookie();
    if (existing) {
        return existing;
    }
    const key = generate();
    writeCookie(COOKIE, key, { maxAgeSeconds: lifetimeSeconds() });
    return key;
}

/**
 * Align every form_key input under `root` with the live key, overwriting any
 * stale baked value.
 */
export function stampFormKey(root: ParentNode = document): string {
    const key = getFormKey();
    root.querySelectorAll<HTMLInputElement>(INPUT_SELECTOR).forEach((input) => {
        input.value = key;
    });
    return key;
}

/**
 * Return the current form key and align every rendered input with it.
 */
export function ensureFormKey(): string {
    return stampFormKey(document);
}

ensureFormKey();

// A form that appears after this ran — mounted by an island, or by any markup
// added later — never went through the pass above; and a cookie that expires
// while the tab sits open leaves even a stamped input orphaned, which is the
// "Invalid Form Key" every Magento storefront hits on a long-lived tab. Stamping
// as the form is submitted covers both. Capture phase, so it lands before any
// handler that reads the form. `form.submit()` fires no event and so bypasses
// this; the pass above is what covers that case.
document.addEventListener(
    'submit',
    (event) => {
        if (event.target instanceof HTMLFormElement) {
            stampFormKey(event.target);
        }
    },
    true
);

export default ensureFormKey;
