// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetStore } from "mage-obsidian/runtime/store.ts";
import {
    consentGate,
    hasConsent,
    notifyConsentChange,
    registerConsentProvider,
    resetConsentProviders,
    type Consent,
    type ConsentCategory,
} from "./consent.ts";

const RESTRICTED_CONFIG: Consent = {
    isCookieRestrictionModeEnabled: true,
    currentWebsite: 1,
    cookieName: "user_allowed_save_cookie",
};

beforeEach(() => {
    resetConsentProviders();
    resetStore();
    document.head.innerHTML = "";
    document.body.innerHTML = "";
    document.cookie = "user_allowed_save_cookie=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("consentGate", () => {
    it("allows analytics and ads immediately when cookie restriction mode is disabled", () => {
        const openConfig: Consent = { ...RESTRICTED_CONFIG, isCookieRestrictionModeEnabled: false };
        const analyticsCallback = vi.fn();
        const adsCallback = vi.fn();

        const analyticsGate = consentGate("analytics", openConfig);
        const adsGate = consentGate("ads", openConfig);

        expect(analyticsGate.isAllowed()).toBe(true);
        expect(adsGate.isAllowed()).toBe(true);

        analyticsGate.whenAllowed(analyticsCallback);
        adsGate.whenAllowed(adsCallback);

        expect(analyticsCallback).toHaveBeenCalledTimes(1);
        expect(adsCallback).toHaveBeenCalledTimes(1);
    });

    it("blocks analytics and ads under cookie restriction mode until shopper grants consent dynamically", () => {
        const analyticsCallback = vi.fn();
        const adsCallback = vi.fn();

        const analyticsGate = consentGate("analytics", RESTRICTED_CONFIG);
        const adsGate = consentGate("ads", RESTRICTED_CONFIG);

        expect(hasConsent(RESTRICTED_CONFIG)).toBe(false);
        expect(analyticsGate.isAllowed()).toBe(false);
        expect(adsGate.isAllowed()).toBe(false);

        analyticsGate.whenAllowed(analyticsCallback);
        const cancelAds = adsGate.whenAllowed(adsCallback);

        expect(analyticsCallback).not.toHaveBeenCalled();
        expect(adsCallback).not.toHaveBeenCalled();

        cancelAds();
        document.cookie = `user_allowed_save_cookie=${encodeURIComponent('{"1":1}')}; path=/`;
        document.dispatchEvent(new CustomEvent("user:allowed:save:cookie"));

        expect(analyticsGate.isAllowed()).toBe(true);
        expect(analyticsCallback).toHaveBeenCalledTimes(1);
        expect(adsCallback).not.toHaveBeenCalled();

        notifyConsentChange();
        expect(analyticsCallback).toHaveBeenCalledTimes(1);
    });

    it("infers restriction mode from the cookie notice banner and site config when config is omitted", () => {
        document.head.innerHTML = `<script type="application/json" id="mage-obsidian-site-config">${JSON.stringify({
            version: 2,
            cookie: { domain: "", path: "/", lifetime: 3600, secure: false, sameSite: "lax" },
            websiteId: 2,
            storeId: 2,
            storeCode: "eu",
            baseUrl: "https://shop.test/",
            locale: "en_US",
            currency: { code: "EUR", precision: 2, decimalSymbol: ".", groupSymbol: ",", groupLength: 3, pattern: "%s" },
            noCookiesUrl: "https://shop.test/cookie/index/noCookies/",
        })}</script>`;
        document.body.innerHTML =
            '<div data-cookie-notice data-cookie-name="user_allowed_save_cookie" hidden></div>';

        const gate = consentGate("analytics");
        expect(gate.isAllowed()).toBe(false);

        document.cookie = `user_allowed_save_cookie=${encodeURIComponent('{"1":1}')}; path=/`;
        expect(gate.isAllowed()).toBe(false);

        document.cookie = `user_allowed_save_cookie=${encodeURIComponent('{"2":1}')}; path=/`;
        expect(gate.isAllowed()).toBe(true);
    });

    it("supports an external CMP provider with independent analytics and ads categories", () => {
        const allowed = new Set<ConsentCategory>();
        let notifyCmp: (() => void) | null = null;

        const unregister = registerConsentProvider({
            hasConsent: (category) => allowed.has(category),
            subscribe: (listener) => {
                notifyCmp = listener;
                return () => {
                    notifyCmp = null;
                };
            },
        });

        const openConfig: Consent = { ...RESTRICTED_CONFIG, isCookieRestrictionModeEnabled: false };
        const analyticsGate = consentGate("analytics", openConfig);
        const adsGate = consentGate("ads", openConfig);

        const onAnalyticsAllowed = vi.fn();
        const onAdsAllowed = vi.fn();
        analyticsGate.whenAllowed(onAnalyticsAllowed);
        adsGate.whenAllowed(onAdsAllowed);

        expect(analyticsGate.isAllowed()).toBe(false);
        expect(adsGate.isAllowed()).toBe(false);

        allowed.add("analytics");
        notifyCmp?.();

        expect(analyticsGate.isAllowed()).toBe(true);
        expect(adsGate.isAllowed()).toBe(false);
        expect(onAnalyticsAllowed).toHaveBeenCalledTimes(1);
        expect(onAdsAllowed).not.toHaveBeenCalled();

        unregister();

        expect(adsGate.isAllowed()).toBe(true);
        expect(onAdsAllowed).toHaveBeenCalledTimes(1);
    });

    it("attaches zero custom properties to window", () => {
        const beforeKeys = new Set(Object.keys(window));

        const gate = consentGate("analytics", RESTRICTED_CONFIG);
        const off = gate.whenAllowed(() => {});
        off();

        const addedKeys = Object.keys(window).filter((key) => !beforeKeys.has(key));
        expect(addedKeys).toEqual([]);
    });
});
