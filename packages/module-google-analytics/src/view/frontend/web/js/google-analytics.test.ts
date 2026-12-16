// This file is part of the MageObsidian - GoogleAnalytics project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { beforeEach, describe, expect, it } from "vitest";
import { __reset as __resetEvents } from "MageObsidian_ModernFrontend::js/events";
import { startAnalytics } from "MageObsidian_Storefront::js/analytics";
import { emitAnalytics, resetAnalyticsBus } from "MageObsidian_Storefront::js/analytics-events";
import {
    notifyConsentChange,
    registerConsentProvider,
    resetConsentProviders,
    type ConsentCategory,
} from "MageObsidian_Storefront::js/consent";
import { startConversion } from "MageObsidian_Storefront::js/google-conversion";
import {
    permittedGoogleConversionSource,
    permittedGoogleTagSource,
    resetGoogleAnalyticsConsumer,
    startGoogleAnalytics,
} from "./google-analytics.ts";

const holder = (): Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void } =>
    window as Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };

const queuedEntries = (): unknown[][] =>
    (holder().dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>));

function renderConsumerConfig(
    overrides: Record<string, unknown> = {},
    until = "interaction",
): void {
    const payload = {
        consent: {
            isCookieRestrictionModeEnabled: false,
            currentWebsite: 1,
            cookieName: "user_allowed_save_cookie",
        },
        ga4: {
            measurementId: "G-OBSIDIAN45",
            src: "https://www.googletagmanager.com/gtag/js?id=G-OBSIDIAN45",
        },
        ads: {
            conversionId: "AW-987654",
            conversionLabel: "buy_lbl",
            src: "https://www.googletagmanager.com/gtag/js?id=AW-987654",
        },
        ...overrides,
    };
    document.body.innerHTML = `<script type="application/json" data-google-analytics-consumer data-until="${until}">${JSON.stringify(payload)}</script>`;
}

beforeEach(() => {
    resetGoogleAnalyticsConsumer();
    resetAnalyticsBus();
    resetConsentProviders();
    __resetEvents();
    document.body.innerHTML = "";
    document.head.querySelectorAll("script").forEach((script) => script.remove());
    delete holder().dataLayer;
    delete holder().gtag;
    const globals = window as unknown as Record<string, unknown>;
    delete globals.google_conversion_id;
    delete globals.google_conversion_value;
    delete globals.google_conversion_currency;
    document.cookie = "user_allowed_save_cookie=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("module-google-analytics consumer", () => {
    it("pushes native IArguments ([object Arguments], never Array) to window.dataLayer for G2", async () => {
        await emitAnalytics("analytics:purchase", {
            transactionId: "000000777",
            currency: "EUR",
            value: 120.5,
            tax: 10.5,
            shipping: 10,
            coupon: "VIP",
            items: [
                {
                    id: "12",
                    sku: "24-MB01",
                    name: "Joust Duffle Bag",
                    price: 50,
                    quantity: 2,
                },
            ],
        });

        renderConsumerConfig({}, "now");
        startGoogleAnalytics(document, window);

        const rawLayer = holder().dataLayer ?? [];
        expect(rawLayer.length).toBeGreaterThanOrEqual(5);
        for (const entry of rawLayer) {
            expect(Object.prototype.toString.call(entry)).toBe("[object Arguments]");
            expect(Array.isArray(entry)).toBe(false);
        }

        const decoded = queuedEntries();
        expect(decoded.filter((entry) => entry[0] === "js")).toHaveLength(1);
        expect(decoded).toContainEqual(["config", "G-OBSIDIAN45", { anonymize_ip: true }]);
        expect(decoded).toContainEqual(["config", "AW-987654"]);
        expect(decoded).toContainEqual([
            "event",
            "purchase",
            {
                transaction_id: "000000777",
                currency: "EUR",
                value: 120.5,
                tax: 10.5,
                shipping: 10,
                coupon: "VIP",
                items: [
                    {
                        item_id: "24-MB01",
                        item_name: "Joust Duffle Bag",
                        price: 50,
                        quantity: 2,
                    },
                ],
            },
        ]);
        expect(decoded).toContainEqual([
            "event",
            "conversion",
            {
                send_to: "AW-987654/buy_lbl",
                value: 120.5,
                currency: "EUR",
                transaction_id: "000000777",
            },
        ]);

        expect(document.head.querySelectorAll('script[src*="id=G-OBSIDIAN45"]')).toHaveLength(1);
        expect(document.head.querySelectorAll('script[src*="id=AW-987654"]')).toHaveLength(1);
    });

    it("maps every analytics:* ecommerce and promotion event onto official GA4 gtag events", async () => {
        renderConsumerConfig({ ads: null }, "interaction");
        startGoogleAnalytics(document, window);

        expect(document.head.querySelectorAll("script")).toHaveLength(0);
        window.dispatchEvent(new Event("pointerdown"));
        expect(document.head.querySelectorAll('script[src*="id=G-OBSIDIAN45"]')).toHaveLength(1);

        const item = {
            id: "12",
            sku: "24-MB01",
            name: "Joust Duffle Bag",
            price: 34,
            quantity: 1,
            category: "Bags",
            variant: "Black",
            index: 0,
            discount: 2,
        };

        await emitAnalytics("analytics:view_item_list", {
            currency: "USD",
            listId: "cat-4",
            listName: "Gear",
            items: [item],
        });
        await emitAnalytics("analytics:select_item", {
            currency: "USD",
            listId: "cat-4",
            listName: "Gear",
            item,
        });
        await emitAnalytics("analytics:add_to_cart", {
            currency: "USD",
            value: 34,
            items: [item],
        });
        await emitAnalytics("analytics:remove_from_cart", {
            currency: "USD",
            value: 34,
            items: [item],
        });
        await emitAnalytics("analytics:begin_checkout", {
            currency: "USD",
            value: 34,
            coupon: "C10",
            items: [item],
        });
        await emitAnalytics("analytics:add_shipping_info", {
            currency: "USD",
            value: 39,
            shippingTier: "Flat Rate",
            items: [item],
        });
        await emitAnalytics("analytics:add_payment_info", {
            currency: "USD",
            value: 39,
            paymentType: "checkmo",
            items: [item],
        });
        await emitAnalytics("analytics:view_promotion", {
            promotionId: "p1",
            promotionName: "Hero",
            creativeName: "Banner",
            creativeSlot: "top",
        });
        await emitAnalytics("analytics:select_promotion", {
            promotionId: "p1",
            promotionName: "Hero",
            creativeName: "Banner",
            creativeSlot: "top",
        });

        const eventsOnly = queuedEntries()
            .filter((entry) => entry[0] === "event")
            .map((entry) => [entry[1], entry[2]]);

        expect(eventsOnly).toEqual([
            [
                "view_item_list",
                {
                    currency: "USD",
                    item_list_id: "cat-4",
                    item_list_name: "Gear",
                    items: [
                        {
                            item_id: "24-MB01",
                            item_name: "Joust Duffle Bag",
                            price: 34,
                            quantity: 1,
                            item_category: "Bags",
                            item_variant: "Black",
                            index: 0,
                            discount: 2,
                            item_list_id: "cat-4",
                            item_list_name: "Gear",
                        },
                    ],
                },
            ],
            [
                "select_item",
                {
                    currency: "USD",
                    item_list_id: "cat-4",
                    item_list_name: "Gear",
                    items: [
                        {
                            item_id: "24-MB01",
                            item_name: "Joust Duffle Bag",
                            price: 34,
                            quantity: 1,
                            item_category: "Bags",
                            item_variant: "Black",
                            index: 0,
                            discount: 2,
                            item_list_id: "cat-4",
                            item_list_name: "Gear",
                        },
                    ],
                },
            ],
            [
                "add_to_cart",
                expect.objectContaining({ currency: "USD", value: 34 }),
            ],
            [
                "remove_from_cart",
                expect.objectContaining({ currency: "USD", value: 34 }),
            ],
            [
                "begin_checkout",
                expect.objectContaining({ currency: "USD", value: 34, coupon: "C10" }),
            ],
            [
                "add_shipping_info",
                expect.objectContaining({ currency: "USD", value: 39, shipping_tier: "Flat Rate" }),
            ],
            [
                "add_payment_info",
                expect.objectContaining({ currency: "USD", value: 39, payment_type: "checkmo" }),
            ],
            [
                "view_promotion",
                { promotion_id: "p1", promotion_name: "Hero", creative_name: "Banner", creative_slot: "top" },
            ],
            [
                "select_promotion",
                { promotion_id: "p1", promotion_name: "Hero", creative_name: "Banner", creative_slot: "top" },
            ],
        ]);
    });

    it("sends each web vital as its own GA4 event with the rating and the cause", async () => {
        renderConsumerConfig({ ads: null }, "now");
        startGoogleAnalytics(document, window);

        await emitAnalytics("analytics:web_vitals", {
            metric: "INP",
            value: 312,
            rating: "needs-improvement",
            pageType: "product",
            navigation: "navigate",
            target: "button#buy.btn",
            detail: { eventType: "click", inputDelay: 10, processingTime: 200, presentationDelay: 102 },
        });
        await emitAnalytics("analytics:web_vitals", {
            metric: "CLS",
            value: 0.0512,
            rating: "good",
            pageType: "home",
            navigation: "prerender",
        });

        const decoded = queuedEntries();
        expect(decoded).toContainEqual([
            "event",
            "INP",
            {
                value: 312,
                metric_value: 312,
                metric_rating: "needs-improvement",
                page_type: "product",
                navigation_type: "navigate",
                debug_target: "button#buy.btn",
                event_type: "click",
                input_delay: 10,
                processing_time: 200,
                presentation_delay: 102,
            },
        ]);
        expect(decoded).toContainEqual([
            "event",
            "CLS",
            {
                value: 51,
                metric_value: 0.0512,
                metric_rating: "good",
                page_type: "home",
                navigation_type: "prerender",
            },
        ]);
    });

    it("enforces independent analytics and ads consent categories and replays once granted", async () => {
        const granted = new Set<ConsentCategory>();
        registerConsentProvider({
            hasConsent: (category) => granted.has(category),
        });

        await emitAnalytics("analytics:purchase", {
            transactionId: "000000500",
            currency: "USD",
            value: 60,
            tax: 5,
            shipping: 5,
            items: [{ id: "1", sku: "S1", name: "Item", price: 50, quantity: 1 }],
        });

        renderConsumerConfig(
            {
                consent: {
                    isCookieRestrictionModeEnabled: true,
                    currentWebsite: 1,
                    cookieName: "user_allowed_save_cookie",
                },
            },
            "now",
        );
        startGoogleAnalytics(document, window);

        expect(holder().dataLayer).toBeUndefined();
        expect(document.head.querySelectorAll("script")).toHaveLength(0);

        granted.add("analytics");
        notifyConsentChange();

        expect(queuedEntries().some((entry) => entry[1] === "G-OBSIDIAN45")).toBe(true);
        expect(queuedEntries().some((entry) => entry[1] === "purchase")).toBe(true);
        expect(queuedEntries().some((entry) => entry[1] === "AW-987654")).toBe(false);
        expect(queuedEntries().some((entry) => entry[1] === "conversion")).toBe(false);
        expect(document.head.querySelectorAll('script[src*="AW-987654"]')).toHaveLength(0);

        granted.add("ads");
        notifyConsentChange();

        expect(queuedEntries().some((entry) => entry[1] === "AW-987654")).toBe(true);
        expect(queuedEntries().some((entry) => entry[1] === "conversion")).toBe(true);
        expect(document.head.querySelectorAll('script[src*="AW-987654"]')).toHaveLength(1);
    });

    it("validates external script URLs against the HTTPS Google host allowlist", () => {
        expect(permittedGoogleTagSource("https://www.googletagmanager.com/gtag/js?id=G-1")).toBe(
            "https://www.googletagmanager.com/gtag/js?id=G-1",
        );
        expect(permittedGoogleTagSource("http://www.googletagmanager.com/gtag/js?id=G-1")).toBeNull();
        expect(permittedGoogleTagSource("https://evil.example/gtag.js")).toBeNull();
        expect(permittedGoogleTagSource("https://user@www.googletagmanager.com/gtag.js")).toBeNull();
        expect(permittedGoogleTagSource("https://www.googletagmanager.com:8443/gtag.js")).toBeNull();

        expect(
            permittedGoogleConversionSource("https://www.googleadservices.com/pagead/conversion.js"),
        ).toBe("https://www.googleadservices.com/pagead/conversion.js");
        expect(
            permittedGoogleConversionSource("https://www.googletagmanager.com/pagead/conversion.js"),
        ).toBeNull();
    });

    it("prevents double-tracking when both module-google-analytics and the deprecated core shim run", async () => {
        await emitAnalytics("analytics:purchase", {
            transactionId: "000000999",
            currency: "USD",
            value: 99.5,
            tax: 8,
            shipping: 5,
            items: [{ id: "1", sku: "SKU-1", name: "Bag", price: 86.5, quantity: 1 }],
        });

        const legacyGaPayload = JSON.stringify({
            isCookieRestrictionModeEnabled: false,
            currentWebsite: 1,
            cookieName: "user_allowed_save_cookie",
            pageTrackingData: { measurementId: "G-OBSIDIAN45" },
            ordersTrackingData: {
                orders: [{ transaction_id: "000000999", value: 99.5, tax: 8, shipping: 5, currency: "USD" }],
                products: [{ item_id: "SKU-1", quantity: 1 }],
            },
            googleAnalyticsAvailable: true,
        }).replace(/"/g, "&quot;");

        const legacyAdsPayload = JSON.stringify({
            isCookieRestrictionModeEnabled: false,
            currentWebsite: 1,
            cookieName: "user_allowed_save_cookie",
            conversionId: "AW-987654",
            src: "https://www.googletagmanager.com/gtag/js?id=AW-987654",
            conversion: {
                sendTo: "AW-987654/buy_lbl",
                value: 99.5,
                currency: "USD",
                transactionId: "000000999",
            },
        }).replace(/"/g, "&quot;");

        const legacyConversionPayload = JSON.stringify({
            isCookieRestrictionModeEnabled: false,
            currentWebsite: 1,
            cookieName: "user_allowed_save_cookie",
            src: "https://www.googleadservices.com/pagead/conversion.js",
            variables: { google_conversion_id: 123456 },
        }).replace(/"/g, "&quot;");

        document.body.innerHTML = `
            <script type="application/json" data-google-analytics-consumer data-until="now">${JSON.stringify({
                consent: {
                    isCookieRestrictionModeEnabled: false,
                    currentWebsite: 1,
                    cookieName: "user_allowed_save_cookie",
                },
                ga4: {
                    measurementId: "G-OBSIDIAN45",
                    src: "https://www.googletagmanager.com/gtag/js?id=G-OBSIDIAN45",
                },
                ads: {
                    conversionId: "AW-987654",
                    conversionLabel: "buy_lbl",
                    src: "https://www.googletagmanager.com/gtag/js?id=AW-987654",
                },
            })}</script>
            <div data-analytics="${legacyGaPayload}" data-until="now" hidden></div>
            <div data-google-ads="${legacyAdsPayload}" data-until="now" hidden></div>
            <div data-google-conversion="${legacyConversionPayload}" hidden></div>
        `;

        startAnalytics(document, window);
        startConversion(document, window);
        startGoogleAnalytics(document, window);
        startAnalytics(document, window);
        startConversion(document, window);

        const entries = queuedEntries();
        expect(entries.filter((entry) => entry[0] === "config" && entry[1] === "G-OBSIDIAN45")).toHaveLength(1);
        expect(entries.filter((entry) => entry[0] === "config" && entry[1] === "AW-987654")).toHaveLength(1);
        expect(entries.filter((entry) => entry[0] === "event" && entry[1] === "purchase")).toHaveLength(1);
        expect(entries.filter((entry) => entry[0] === "event" && entry[1] === "conversion")).toHaveLength(1);
        expect((window as unknown as Record<string, unknown>).google_conversion_id).toBeUndefined();
    });

    it("supports legacy google/adwords/* conversion block gated by ads consent", async () => {
        await emitAnalytics("analytics:purchase", {
            transactionId: "000000321",
            currency: "EUR",
            value: 149.99,
            tax: 10,
            shipping: 0,
            items: [{ id: "1", sku: "SKU-1", name: "Watch", price: 149.99, quantity: 1 }],
        });

        document.body.innerHTML = `<script type="application/json" data-google-legacy-ads>${JSON.stringify({
            consent: {
                isCookieRestrictionModeEnabled: false,
                currentWebsite: 1,
                cookieName: "user_allowed_save_cookie",
            },
            src: "https://www.googleadservices.com/pagead/conversion.js",
            dynamicValue: true,
            sendCurrency: true,
            variables: {
                google_conversion_id: 777888,
                google_conversion_label: "legacy_lbl",
                google_conversion_value: 0,
            },
        })}</script>`;

        startGoogleAnalytics(document, window);

        const globals = window as unknown as Record<string, unknown>;
        expect(globals.google_conversion_id).toBe(777888);
        expect(globals.google_conversion_value).toBe(149.99);
        expect(globals.google_conversion_currency).toBe("EUR");
        expect(
            document.head.querySelector('script[src="https://www.googleadservices.com/pagead/conversion.js"]'),
        ).not.toBeNull();
    });
});
