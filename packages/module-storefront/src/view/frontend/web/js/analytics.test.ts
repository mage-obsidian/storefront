// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { beforeEach, describe, expect, it } from "vitest";
import {
    LEGACY_ANALYTICS_SHIM_DEPRECATED,
    advertise,
    mayAdvertise,
    mayReport,
    permittedGoogleAdsSource,
    report,
    startAnalytics,
    type AdsConfig,
    type AnalyticsConfig,
} from "./analytics.ts";
import { claimGoogleAnalyticsConsumer, resetAnalyticsBus } from "./analytics-events.ts";

const CONFIG: AnalyticsConfig = {
    isCookieRestrictionModeEnabled: false,
    currentWebsite: 1,
    cookieName: "user_allowed_save_cookie",
    pageTrackingData: { measurementId: "G-OBSIDIAN" },
    ordersTrackingData: {},
    googleAnalyticsAvailable: true,
};

const declare = (config: Partial<AnalyticsConfig>, attributes = ""): void => {
    const payload = JSON.stringify({ ...CONFIG, ...config }).replace(/"/g, "&quot;");
    document.body.innerHTML = `<div data-analytics="${payload}" data-deferred-script data-src="https://tag.test/gtag.js" ${attributes} hidden></div>`;
};

const holder = (): Window & { dataLayer?: unknown[]; gtag?: unknown } =>
    window as Window & { dataLayer?: unknown[]; gtag?: unknown };

beforeEach(() => {
    resetAnalyticsBus();
    document.body.innerHTML = "";
    document.head.querySelectorAll("script").forEach((script) => script.remove());
    delete holder().dataLayer;
    delete holder().gtag;
    document.cookie = "user_allowed_save_cookie=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("mayReport", () => {
    it("reports when the store asks for no consent", () => {
        expect(mayReport(CONFIG)).toBe(true);
    });

    // The platform's rule, not one of our own.
    it("waits for consent when the store restricts cookies", () => {
        expect(mayReport({ ...CONFIG, isCookieRestrictionModeEnabled: true })).toBe(false);
    });

    it("reports once this website has been accepted", () => {
        document.cookie = `user_allowed_save_cookie=${encodeURIComponent('{"1":1}')}; path=/`;

        expect(mayReport({ ...CONFIG, isCookieRestrictionModeEnabled: true })).toBe(true);
    });

    it("does not take another website's consent for this one", () => {
        document.cookie = `user_allowed_save_cookie=${encodeURIComponent('{"2":1}')}; path=/`;

        expect(mayReport({ ...CONFIG, isCookieRestrictionModeEnabled: true })).toBe(false);
    });

    it("says nothing without a measurement id", () => {
        expect(mayReport({ ...CONFIG, pageTrackingData: { measurementId: "" } })).toBe(false);
    });

    it("says nothing when the platform reports the integration unavailable", () => {
        expect(mayReport({ ...CONFIG, googleAnalyticsAvailable: false })).toBe(false);
    });
});

describe("report", () => {
    it("queues the page view as native IArguments objects so gtag.js drains it when it lands", () => {
        report(CONFIG, window);

        const entries = holder().dataLayer ?? [];
        expect(entries).toHaveLength(2);
        for (const entry of entries) {
            expect(Object.prototype.toString.call(entry)).toBe("[object Arguments]");
            expect(Array.isArray(entry)).toBe(false);
        }
        expect(queued()).toEqual([
            expect.arrayContaining(["js"]),
            ["config", "G-OBSIDIAN", { anonymize_ip: true }],
        ]);
    });

    /**
     * A purchase reported without its lines is a number nobody can reconcile,
     * and it is the one event a store cannot re-derive later.
     */
    it("reports the purchase with the order and its lines as an IArguments entry", () => {
        report(
            {
                ...CONFIG,
                ordersTrackingData: {
                    orders: [{ transaction_id: "000000123", value: 99.5, tax: 8, shipping: 5, currency: "USD" }],
                    products: [{ item_id: "SKU-1", quantity: 2 }],
                },
            },
            window,
        );

        const rawPurchase = (holder().dataLayer ?? []).find(
            (entry) =>
                (entry as ArrayLike<unknown>)[0] === "event" &&
                (entry as ArrayLike<unknown>)[1] === "purchase",
        );
        expect(rawPurchase).toBeDefined();
        expect(Object.prototype.toString.call(rawPurchase)).toBe("[object Arguments]");
        expect(Array.isArray(rawPurchase)).toBe(false);
        const purchase = Array.from(rawPurchase as ArrayLike<unknown>);
        expect(purchase[2]).toMatchObject({ transaction_id: "000000123", value: 99.5, items: [{ item_id: "SKU-1" }] });
    });

    it("reports no purchase on a page that placed no order", () => {
        report(CONFIG, window);

        expect(queued().some((entry) => entry[1] === "purchase")).toBe(false);
    });
});

describe("startAnalytics", () => {
    it("reads the platform's own payload off the page", () => {
        declare({});

        startAnalytics(document, window);

        expect(holder().dataLayer).toBeDefined();
    });

    it("reports nothing at all when consent is missing", () => {
        declare({ isCookieRestrictionModeEnabled: true });

        startAnalytics(document, window);

        expect(holder().dataLayer).toBeUndefined();
    });

    /**
     * The point of the pairing: the library itself is third-party and waits, so
     * a page that nobody touches never pays for it.
     */
    it("fetches the library only once the shopper has done something", () => {
        declare({});

        startAnalytics(document, window);
        expect(document.head.querySelectorAll('script[src*="googletagmanager"]')).toHaveLength(0);

        window.dispatchEvent(new Event("pointerdown"));

        const script = document.head.querySelector('script[src*="googletagmanager"]');
        expect(script?.getAttribute("src")).toContain("id=G-OBSIDIAN");
    });

    // A purchase that waits for an interaction is a purchase that is never
    // reported: the success page declares the bypass.
    it("fetches it straight away where the page declares a bypass", () => {
        declare({}, 'data-until="now" data-reason="a purchase that waits is never reported"');

        startAnalytics(document, window);

        expect(document.head.querySelectorAll('script[src*="googletagmanager"]')).toHaveLength(1);
    });

    it("survives a payload it cannot read", () => {
        document.body.innerHTML = '<div data-analytics="{oops"></div>';

        expect(() => startAnalytics(document, window)).not.toThrow();
    });

    it("survives a payload that is not an object", () => {
        document.body.innerHTML = '<div data-analytics="null"></div><div data-google-ads="7"></div>';

        expect(() => startAnalytics(document, window)).not.toThrow();
    });

    it("reports order totals that arrive as text as numbers", () => {
        declare({
            ordersTrackingData: {
                orders: [{ transaction_id: "000000123", value: "99.50", tax: "8.00", shipping: "5.00", currency: "USD" }],
                products: [{ item_id: "SKU-1", quantity: 2 }],
            },
        } as never);

        startAnalytics(document, window);

        const purchase = (holder().dataLayer ?? []).find(
            (entry) => Array.from(entry as ArrayLike<unknown>)[1] === "purchase",
        ) as ArrayLike<unknown>;
        expect(Array.from(purchase)[2]).toMatchObject({ value: 99.5, tax: 8, shipping: 5, items: [{ item_id: "SKU-1" }] });
    });
});

const ADS: AdsConfig = {
    isCookieRestrictionModeEnabled: false,
    currentWebsite: 1,
    cookieName: "user_allowed_save_cookie",
    conversionId: "AW-123456",
    src: "https://www.googletagmanager.com/gtag/js?id=AW-123456",
};

const declareAds = (config: Partial<AdsConfig>, attributes = ""): void => {
    const payload = JSON.stringify({ ...ADS, ...config }).replace(/"/g, "&quot;");
    document.body.innerHTML = `<div data-google-ads="${payload}" ${attributes} hidden></div>`;
};

const queued = (): unknown[][] => (holder().dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>));

describe("mayAdvertise", () => {
    it("advertises when the store asks for no consent", () => {
        expect(mayAdvertise(ADS)).toBe(true);
    });

    it("waits for consent when the store restricts cookies", () => {
        expect(mayAdvertise({ ...ADS, isCookieRestrictionModeEnabled: true })).toBe(false);
    });

    it("advertises once this website has been accepted", () => {
        document.cookie = `user_allowed_save_cookie=${encodeURIComponent('{"1":1}')}; path=/`;

        expect(mayAdvertise({ ...ADS, isCookieRestrictionModeEnabled: true })).toBe(true);
    });

    it("says nothing without a conversion id", () => {
        expect(mayAdvertise({ ...ADS, conversionId: "" })).toBe(false);
    });
});

describe("advertise", () => {
    it("queues the tag for the configured id", () => {
        advertise(ADS, window);

        expect(queued()).toEqual([expect.arrayContaining(["js"]), ["config", "AW-123456"]]);
    });

    it("reports the conversion with the order value and currency", () => {
        advertise(
            {
                ...ADS,
                conversion: { sendTo: "AW-123456/label", value: 99.5, currency: "USD", transactionId: "000000123" },
            },
            window,
        );

        expect(queued()).toContainEqual([
            "event",
            "conversion",
            { send_to: "AW-123456/label", value: 99.5, currency: "USD", transaction_id: "000000123" },
        ]);
    });

    it("reports no conversion on a page that placed no order", () => {
        advertise(ADS, window);

        expect(queued().some((entry) => entry[1] === "conversion")).toBe(false);
    });

    it("does not start the queue twice when analytics already did", () => {
        report(CONFIG, window);
        advertise(ADS, window);

        expect(queued().filter((entry) => entry[0] === "js")).toHaveLength(1);
    });
});

describe("startAnalytics for Google Ads", () => {
    it("fetches the library only once the shopper has done something", () => {
        declareAds({});

        startAnalytics(document, window);
        expect(document.head.querySelectorAll('script[src*="AW-123456"]')).toHaveLength(0);

        window.dispatchEvent(new Event("pointerdown"));

        expect(document.head.querySelectorAll('script[src*="AW-123456"]')).toHaveLength(1);
    });

    it("fetches it straight away where the page declares a bypass", () => {
        declareAds({}, 'data-until="now" data-reason="a purchase that waits is never reported"');

        startAnalytics(document, window);

        expect(document.head.querySelectorAll('script[src*="AW-123456"]')).toHaveLength(1);
    });

    it("loads and queues nothing when consent is missing", () => {
        declareAds({ isCookieRestrictionModeEnabled: true }, 'data-until="now"');

        startAnalytics(document, window);

        expect(holder().dataLayer).toBeUndefined();
        expect(document.head.querySelectorAll("script")).toHaveLength(0);
    });

    it("does not fetch the same library twice", () => {
        declareAds({}, 'data-until="now"');

        startAnalytics(document, window);
        startAnalytics(document, window);

        expect(document.head.querySelectorAll('script[src*="AW-123456"]')).toHaveLength(1);
    });

    it("survives a payload it cannot read", () => {
        document.body.innerHTML = '<div data-google-ads="{oops"></div>';

        expect(() => startAnalytics(document, window)).not.toThrow();
    });

    it.each([
        "https://www.googletagmanager.com/gtag/js?id=AW-123456",
        "https://www.googleadservices.com/pagead/conversion_async.js",
        "https://googleads.g.doubleclick.net/pagead/viewthroughconversion/123/",
    ])("permits allowlisted HTTPS Google Ads host %s", (src) => {
        expect(permittedGoogleAdsSource(src)).toBe(src);
        declareAds({ src }, 'data-until="now"');

        startAnalytics(document, window);

        expect(document.head.querySelectorAll("script")).toHaveLength(1);
    });

    it.each([
        "http://www.googletagmanager.com/gtag/js?id=AW-123456",
        "javascript:alert(1)",
        "data:text/javascript,alert(1)",
        "https://evil.example/gtag.js",
        "https://www.googletagmanager.com.evil.example/gtag.js",
        "https://www.googletagmanager.com:8443/gtag/js?id=AW-123456",
        "https://user@www.googletagmanager.com/gtag/js?id=AW-123456",
        "/local/gtag.js",
        "",
    ])("refuses untrusted or non-HTTPS Google Ads source %s", (src) => {
        expect(permittedGoogleAdsSource(src)).toBeNull();
        declareAds({ src }, 'data-until="now"');

        startAnalytics(document, window);

        expect(document.head.querySelectorAll("script")).toHaveLength(0);
    });

    it("declares 4.5 deprecation metadata and suppresses emission when module-google-analytics is active", () => {
        expect(LEGACY_ANALYTICS_SHIM_DEPRECATED).toEqual({
            since: "4.5.0",
            removeIn: "5.0.0",
            replacement: "mage-obsidian/module-google-analytics",
        });

        declare({}, 'data-until="now"');
        const release = claimGoogleAnalyticsConsumer();

        startAnalytics(document, window);

        expect(holder().dataLayer).toBeUndefined();
        expect(document.head.querySelectorAll("script")).toHaveLength(0);

        release();
    });

    it("suppresses legacy shim emission when the DOM carries a module-google-analytics consumer marker", () => {
        const payload = JSON.stringify(CONFIG).replace(/"/g, "&quot;");
        document.body.innerHTML = `
            <script type="application/json" data-google-analytics-consumer>{}</script>
            <div data-analytics="${payload}" data-until="now" hidden></div>
        `;

        startAnalytics(document, window);

        expect(holder().dataLayer).toBeUndefined();
        expect(document.head.querySelectorAll("script")).toHaveLength(0);
    });
});
