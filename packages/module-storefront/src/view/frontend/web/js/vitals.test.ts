// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { __reset as __resetEvents } from "MageObsidian_ModernFrontend::js/events";
import type { VitalsEnvironment } from "mage-obsidian/runtime/vitals.ts";
import { onAnalyticsEvent, resetAnalyticsBus, type AnalyticsWebVitalsEvent } from "./analytics-events.ts";
import { notifyConsentChange } from "./consent.ts";
import { isSampled, startFieldVitals } from "./vitals.ts";

function renderConfig(overrides: Record<string, unknown> = {}): void {
    const config = {
        sampleRate: 100,
        pageType: "category",
        consent: { isCookieRestrictionModeEnabled: false, currentWebsite: 1, cookieName: "user_allowed_save_cookie" },
        ...overrides,
    };
    document.body.innerHTML = `<script type="application/json" data-vitals-config>${JSON.stringify(config)}</script>`;
}

function fakeEnvironment() {
    const hidden = new Set<() => void>();
    const observers = new Map<string, (entries: readonly unknown[]) => void>();
    const environment: VitalsEnvironment = {
        supports: () => true,
        observe(entryType, handler) {
            observers.set(entryType, handler);
            return () => observers.delete(entryType);
        },
        now: () => 60_000,
        isPrerendering: () => false,
        isHidden: () => false,
        activationStart: () => 0,
        navigationType: () => "navigate",
        onHidden(handler) {
            hidden.add(handler);
            return () => hidden.delete(handler);
        },
        onActivated: () => () => {},
        onRestored: () => () => {},
        onFirstInput: () => () => {},
        afterNextPaint: () => {},
    };
    return {
        environment,
        observing: () => observers.size,
        push: (entryType: string, ...entries: unknown[]) => observers.get(entryType)?.(entries),
        hide: () => hidden.forEach((handler) => handler()),
    };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("field vitals", () => {
    let received: AnalyticsWebVitalsEvent[];
    let off: () => void;
    let teardown: () => void;

    beforeEach(() => {
        __resetEvents();
        resetAnalyticsBus();
        document.cookie = "user_allowed_save_cookie=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
        received = [];
        off = onAnalyticsEvent("analytics:web_vitals", (payload) => {
            received.push(payload);
        });
        teardown = () => {};
    });

    afterEach(() => {
        teardown();
        off();
        document.body.innerHTML = "";
    });

    it("publishes the measurements with the page type when the visit ends", async () => {
        renderConfig();
        const fake = fakeEnvironment();
        teardown = startFieldVitals({ environment: fake.environment });

        fake.push("largest-contentful-paint", { startTime: 1800 });
        fake.hide();
        await flush();

        expect(received.map((payload) => [payload.metric, payload.value, payload.pageType])).toEqual([
            ["LCP", 1800, "category"],
            ["CLS", 0, "category"],
        ]);
    });

    it("does nothing without a configuration block", async () => {
        document.body.innerHTML = "";
        const fake = fakeEnvironment();
        teardown = startFieldVitals({ environment: fake.environment });

        expect(fake.observing()).toBe(0);
    });

    it("does nothing when the configuration is not valid", () => {
        document.body.innerHTML = '<script type="application/json" data-vitals-config>{not json</script>';
        const fake = fakeEnvironment();
        teardown = startFieldVitals({ environment: fake.environment });

        expect(fake.observing()).toBe(0);
    });

    it("waits for consent and measures the whole page once it arrives", async () => {
        renderConfig({
            consent: { isCookieRestrictionModeEnabled: true, currentWebsite: 1, cookieName: "user_allowed_save_cookie" },
        });
        const fake = fakeEnvironment();
        teardown = startFieldVitals({ environment: fake.environment });

        expect(fake.observing()).toBe(0);
        fake.hide();
        await flush();
        expect(received).toEqual([]);

        document.cookie = `user_allowed_save_cookie=${encodeURIComponent(JSON.stringify({ 1: 1 }))}; path=/`;
        notifyConsentChange();
        expect(fake.observing()).toBeGreaterThan(0);

        fake.push("largest-contentful-paint", { startTime: 900 });
        fake.hide();
        await flush();

        expect(received.map((payload) => payload.metric)).toEqual(["LCP", "CLS"]);
    });

    it("emits nothing when consent is refused", async () => {
        renderConfig({
            consent: { isCookieRestrictionModeEnabled: true, currentWebsite: 1, cookieName: "user_allowed_save_cookie" },
        });
        const fake = fakeEnvironment();
        teardown = startFieldVitals({ environment: fake.environment });

        fake.push("largest-contentful-paint", { startTime: 900 });
        fake.hide();
        await flush();

        expect(received).toEqual([]);
    });

    it("skips a visit that the draw leaves out and does not touch the device", async () => {
        renderConfig({ sampleRate: 10 });
        const fake = fakeEnvironment();
        const before = { cookie: document.cookie, local: window.localStorage.length, session: window.sessionStorage.length };
        teardown = startFieldVitals({ environment: fake.environment, random: () => 0.5 });

        expect(fake.observing()).toBe(0);
        expect(document.cookie).toBe(before.cookie);
        expect(window.localStorage.length).toBe(before.local);
        expect(window.sessionStorage.length).toBe(before.session);
    });

    it("measures a visit that the draw includes without storing anything", async () => {
        renderConfig({ sampleRate: 10 });
        const fake = fakeEnvironment();
        const before = { cookie: document.cookie, local: window.localStorage.length, session: window.sessionStorage.length };
        teardown = startFieldVitals({ environment: fake.environment, random: () => 0.05 });

        fake.hide();
        await flush();

        expect(received.length).toBeGreaterThan(0);
        expect(document.cookie).toBe(before.cookie);
        expect(window.localStorage.length).toBe(before.local);
        expect(window.sessionStorage.length).toBe(before.session);
    });

    it("draws again on every start instead of remembering the outcome", () => {
        renderConfig({ sampleRate: 50 });
        const first = fakeEnvironment();
        const second = fakeEnvironment();

        const stopFirst = startFieldVitals({ environment: first.environment, random: () => 0.9 });
        const stopSecond = startFieldVitals({ environment: second.environment, random: () => 0.1 });
        teardown = () => {
            stopFirst();
            stopSecond();
        };

        expect(first.observing()).toBe(0);
        expect(second.observing()).toBeGreaterThan(0);
    });

    it("stops observing when torn down", () => {
        renderConfig();
        const fake = fakeEnvironment();
        const stop = startFieldVitals({ environment: fake.environment });
        expect(fake.observing()).toBeGreaterThan(0);

        stop();

        expect(fake.observing()).toBe(0);
    });
});

describe("isSampled", () => {
    it.each([
        [0, 0, false],
        [-5, 0, false],
        [Number.NaN, 0, false],
        [100, 0.999, true],
        [150, 0.999, true],
        [10, 0.099, true],
        [10, 0.1, false],
    ])("rate %s with draw %s is %s", (rate, draw, expected) => {
        expect(isSampled(rate, () => draw)).toBe(expected);
    });
});
