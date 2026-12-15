// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { store } from "mage-obsidian/runtime/store.ts";
import { bool, int, map, text } from "MageObsidian_ModernFrontend::js/payload";

export interface Consent {
    isCookieRestrictionModeEnabled: boolean;
    currentWebsite: number;
    cookieName: string;
}

export type ConsentCategory = "analytics" | "ads";

export interface ConsentContext {
    readonly config: Consent;
    readonly document: Document;
}

export interface ConsentProvider {
    hasConsent(category: ConsentCategory, context: ConsentContext): boolean;
    subscribe?(listener: () => void): () => void;
}

export interface ConsentGate {
    readonly category: ConsentCategory;
    isAllowed(): boolean;
    whenAllowed(callback: () => void): () => void;
}

export const consentFields = {
    isCookieRestrictionModeEnabled: bool(false),
    currentWebsite: int(0),
    cookieName: text(""),
};

const DEFAULT_COOKIE_NAME = "user_allowed_save_cookie";
const NATIVE_ALLOW_EVENT = "user:allowed:save:cookie";
const acceptedWebsites = map(int(null));
const changeListeners = new Set<() => void>();
let activeProvider: ConsentProvider | null = null;
let unsubscribeProvider: (() => void) | null = null;

const cookie = (name: string, doc: Document): string | null => {
    const match = doc.cookie.match(new RegExp(`(?:^|; )${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : null;
};

/**
 * Magento's rule, not one of our own: with cookie restriction on, nothing is
 * reported until the shopper has accepted for this website.
 */
export function hasConsent(config: Consent, doc: Document = document): boolean {
    if (!config.isCookieRestrictionModeEnabled) {
        return true;
    }

    const accepted = cookie(config.cookieName, doc);
    if (!accepted) {
        return false;
    }
    try {
        return acceptedWebsites(JSON.parse(accepted))[config.currentWebsite] === 1;
    } catch {
        return false;
    }
}

export function notifyConsentChange(): void {
    for (const listener of Array.from(changeListeners)) {
        listener();
    }
}

export function registerConsentProvider(provider: ConsentProvider): () => void {
    unsubscribeProvider?.();
    activeProvider = provider;
    unsubscribeProvider = provider.subscribe ? provider.subscribe(notifyConsentChange) : null;
    notifyConsentChange();

    return () => {
        if (activeProvider === provider) {
            unsubscribeProvider?.();
            unsubscribeProvider = null;
            activeProvider = null;
            notifyConsentChange();
        }
    };
}

export function resetConsentProviders(): void {
    unsubscribeProvider?.();
    unsubscribeProvider = null;
    activeProvider = null;
    changeListeners.clear();
}

function resolveConsentConfig(partial: Partial<Consent> | undefined, doc: Document): Consent {
    const banner =
        typeof doc.querySelector === "function"
            ? doc.querySelector<HTMLElement>("[data-cookie-notice]")
            : null;
    const isCookieRestrictionModeEnabled =
        partial?.isCookieRestrictionModeEnabled ?? banner !== null;
    const currentWebsite = partial?.currentWebsite ?? store()?.websiteId ?? 1;
    const cookieName =
        (partial?.cookieName && partial.cookieName !== "" ? partial.cookieName : undefined) ??
        (banner?.dataset?.cookieName && banner.dataset.cookieName !== ""
            ? banner.dataset.cookieName
            : undefined) ??
        DEFAULT_COOKIE_NAME;

    return {
        isCookieRestrictionModeEnabled,
        currentWebsite,
        cookieName,
    };
}

export function consentGate(
    category: ConsentCategory,
    config?: Partial<Consent>,
    doc: Document = document,
): ConsentGate {
    const isAllowed = (): boolean => {
        const resolved = resolveConsentConfig(config, doc);
        if (activeProvider !== null) {
            return activeProvider.hasConsent(category, { config: resolved, document: doc });
        }
        return hasConsent(resolved, doc);
    };

    const whenAllowed = (callback: () => void): () => void => {
        if (isAllowed()) {
            callback();
            return () => {};
        }

        let settled = false;
        const cleanup = (): void => {
            if (settled) {
                return;
            }
            settled = true;
            changeListeners.delete(check);
            doc.removeEventListener?.(NATIVE_ALLOW_EVENT, check);
        };

        const check = (): void => {
            if (!settled && isAllowed()) {
                cleanup();
                callback();
            }
        };

        changeListeners.add(check);
        doc.addEventListener?.(NATIVE_ALLOW_EVENT, check);

        return cleanup;
    };

    return {
        category,
        isAllowed,
        whenAllowed,
    };
}
