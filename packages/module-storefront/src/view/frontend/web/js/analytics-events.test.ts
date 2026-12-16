// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { beforeEach, describe, expect, it } from "vitest";
import events, { __reset as __resetEvents } from "MageObsidian_ModernFrontend::js/events";
import {
    ANALYTICS_EVENTS,
    ANALYTICS_SCHEMA_VERSION,
    MAX_ANALYTICS_REPLAY_ENTRIES,
    claimGoogleAnalyticsConsumer,
    emitAnalytics,
    isGoogleAnalyticsConsumerClaimed,
    onAnalytics,
    onAnalyticsEvent,
    resetAnalyticsBus,
    type AnalyticsEnvelope,
} from "./analytics-events.ts";

beforeEach(() => {
    __resetEvents();
    resetAnalyticsBus();
});

describe("analytics-events", () => {
    it("emits all schema: 1 events onto eventManager in display currency", async () => {
        const observed: string[] = [];
        for (const name of ANALYTICS_EVENTS) {
            events.observe(name, (payload) => {
                expect(payload.schema).toBe(ANALYTICS_SCHEMA_VERSION);
                observed.push(name);
            });
        }

        const item = { id: "12", sku: "24-MB01", name: "Joust Duffle Bag", price: 34, quantity: 1, index: 0 };

        await emitAnalytics("analytics:view_item_list", {
            currency: "EUR",
            listId: "category-4",
            listName: "Gear",
            items: [item],
        });
        await emitAnalytics("analytics:select_item", {
            currency: "EUR",
            listId: "category-4",
            listName: "Gear",
            item,
        });
        await emitAnalytics("analytics:add_to_cart", {
            currency: "EUR",
            value: 34,
            items: [item],
        });
        await emitAnalytics("analytics:remove_from_cart", {
            currency: "EUR",
            value: 34,
            items: [item],
        });
        await emitAnalytics("analytics:begin_checkout", {
            currency: "EUR",
            value: 34,
            coupon: "WELCOME10",
            items: [item],
        });
        await emitAnalytics("analytics:add_shipping_info", {
            currency: "EUR",
            value: 39,
            shippingTier: "Flat Rate - Fixed",
            items: [item],
        });
        await emitAnalytics("analytics:add_payment_info", {
            currency: "EUR",
            value: 39,
            paymentType: "checkmo",
            items: [item],
        });
        await emitAnalytics("analytics:purchase", {
            transactionId: "000000123",
            currency: "EUR",
            value: 42.12,
            tax: 3.12,
            shipping: 5,
            coupon: "WELCOME10",
            items: [item],
        });
        await emitAnalytics("analytics:view_promotion", {
            promotionId: "hero-1",
            promotionName: "Spring Gear",
            creativeName: "Banner",
            creativeSlot: "home-top",
        });
        await emitAnalytics("analytics:select_promotion", {
            promotionId: "hero-1",
            promotionName: "Spring Gear",
            creativeName: "Banner",
            creativeSlot: "home-top",
        });
        await emitAnalytics("analytics:web_vitals", {
            metric: "LCP",
            value: 1800,
            rating: "good",
            pageType: "home",
            navigation: "navigate",
        });

        expect(observed).toEqual([...ANALYTICS_EVENTS]);
    });

    it("strips unexpected runtime PII fields from payloads and items", async () => {
        const untypedPayload = {
            currency: "EUR",
            value: 68,
            email: "shopper@example.com",
            phone: "+15550000000",
            street: ["742 Evergreen Terrace"],
            items: [
                {
                    id: "12",
                    sku: "24-MB01",
                    name: "Joust Duffle Bag",
                    price: 34,
                    quantity: 2,
                    customerEmail: "shopper@example.com",
                    telephone: "+15550000000",
                },
            ],
        };

        const emitted = await emitAnalytics(
            "analytics:begin_checkout",
            untypedPayload as unknown as Parameters<typeof emitAnalytics<"analytics:begin_checkout">>[1],
        );

        expect(emitted).toEqual({
            schema: 1,
            currency: "EUR",
            value: 68,
            items: [
                {
                    id: "12",
                    sku: "24-MB01",
                    name: "Joust Duffle Bag",
                    price: 34,
                    quantity: 2,
                },
            ],
        });
        expect("email" in emitted).toBe(false);
        expect("phone" in emitted).toBe(false);
        expect("street" in emitted).toBe(false);
        expect("customerEmail" in emitted.items[0]).toBe(false);
        expect("telephone" in emitted.items[0]).toBe(false);
    });

    it("replays buffered events in chronological order before live events when replay: true", async () => {
        const item = { id: "1", sku: "SKU-1", name: "Tee", price: 20, quantity: 1 };

        await emitAnalytics("analytics:view_item_list", {
            currency: "USD",
            listId: "cat-2",
            items: [item],
        });
        await emitAnalytics("analytics:select_item", {
            currency: "USD",
            listId: "cat-2",
            item,
        });
        await emitAnalytics("analytics:purchase", {
            transactionId: "100042",
            currency: "USD",
            value: 25,
            tax: 0,
            shipping: 5,
            items: [item],
        });

        const received: AnalyticsEnvelope[] = [];
        const unsubscribe = onAnalytics(
            (envelope) => {
                received.push(envelope);
            },
            { replay: true },
        );

        await emitAnalytics("analytics:view_promotion", {
            promotionId: "promo-after",
        });

        expect(received.map((entry) => entry.event)).toEqual([
            "analytics:view_item_list",
            "analytics:select_item",
            "analytics:purchase",
            "analytics:view_promotion",
        ]);
        expect(received[2].event === "analytics:purchase" && received[2].payload.transactionId).toBe("100042");

        unsubscribe();
        await emitAnalytics("analytics:select_promotion", { promotionId: "ignored" });
        expect(received).toHaveLength(4);
    });

    it("skips historical events when replay is omitted or false", async () => {
        const item = { id: "1", sku: "SKU-1", name: "Tee", price: 20, quantity: 1 };
        await emitAnalytics("analytics:add_to_cart", {
            currency: "USD",
            value: 20,
            items: [item],
        });

        const received: string[] = [];
        const off = onAnalytics((envelope) => {
            received.push(envelope.event);
        });

        await emitAnalytics("analytics:remove_from_cart", {
            currency: "USD",
            value: 20,
            items: [item],
        });

        expect(received).toEqual(["analytics:remove_from_cart"]);
        off();
    });

    it("caps the replay ring buffer to MAX_ANALYTICS_REPLAY_ENTRIES", async () => {
        for (let index = 0; index < MAX_ANALYTICS_REPLAY_ENTRIES + 5; index += 1) {
            await emitAnalytics("analytics:view_promotion", {
                promotionId: `promo-${index}`,
            });
        }

        const replayedIds: string[] = [];
        const off = onAnalyticsEvent(
            "analytics:view_promotion",
            (payload) => {
                if (payload.promotionId) {
                    replayedIds.push(payload.promotionId);
                }
            },
            { replay: true },
        );

        expect(replayedIds).toHaveLength(MAX_ANALYTICS_REPLAY_ENTRIES);
        expect(replayedIds[0]).toBe("promo-5");
        expect(replayedIds.at(-1)).toBe(`promo-${MAX_ANALYTICS_REPLAY_ENTRIES + 4}`);
        off();
    });

    it("attaches zero custom analytics properties to window", async () => {
        const beforeKeys = new Set(Object.keys(window));

        await emitAnalytics("analytics:view_promotion", { promotionId: "no-globals" });
        const off = onAnalytics(() => {}, { replay: true });
        const releaseClaim = claimGoogleAnalyticsConsumer();

        const addedKeys = Object.keys(window).filter((key) => !beforeKeys.has(key));
        expect(addedKeys).toEqual([]);
        expect(isGoogleAnalyticsConsumerClaimed()).toBe(true);

        releaseClaim();
        expect(isGoogleAnalyticsConsumerClaimed()).toBe(false);
        off();
    });

    describe("analytics:web_vitals", () => {
        const base = {
            metric: "INP" as const,
            value: 312.6,
            rating: "needs-improvement" as const,
            pageType: "product" as const,
            navigation: "navigate" as const,
        };

        it("keeps the measurement and rounds it", async () => {
            const payload = await emitAnalytics("analytics:web_vitals", {
                ...base,
                target: "button#buy.btn.btn-primary",
                detail: { eventType: "click", inputDelay: 10.4, processingTime: 50.6, presentationDelay: 90 },
            });

            expect(payload).toEqual({
                schema: 1,
                metric: "INP",
                value: 313,
                rating: "needs-improvement",
                pageType: "product",
                navigation: "navigate",
                target: "button#buy.btn.btn-primary",
                detail: { eventType: "click", inputDelay: 10, processingTime: 51, presentationDelay: 90 },
            });
        });

        it("keeps four decimals for CLS", async () => {
            const payload = await emitAnalytics("analytics:web_vitals", {
                ...base,
                metric: "CLS",
                value: 0.123456,
                rating: "needs-improvement",
            });

            expect(payload.value).toBe(0.1235);
        });

        it("falls back instead of carrying values outside the schema", async () => {
            const payload = await emitAnalytics("analytics:web_vitals", {
                metric: "TTFB",
                value: Number.NaN,
                rating: "great",
                pageType: "/customer/account/",
                navigation: "teleport",
            } as never);

            expect(payload).toEqual({
                schema: 1,
                metric: "LCP",
                value: 0,
                rating: "poor",
                pageType: "other",
                navigation: "navigate",
            });
        });

        it.each([
            "a text with spaces",
            "img[src='https://shop.test/?token=1']",
            "div#user@example.com",
            `div.${"x".repeat(120)}`,
            "<script>",
        ])("drops a target that could carry page content: %s", async (target) => {
            const payload = await emitAnalytics("analytics:web_vitals", { ...base, target });

            expect(payload.target).toBeUndefined();
        });

        it("drops a detail whose event type is not a plain event name", async () => {
            const payload = await emitAnalytics("analytics:web_vitals", {
                ...base,
                detail: { eventType: "click https://shop.test/?q=1", inputDelay: 1, processingTime: 1, presentationDelay: 1 },
            });

            expect(payload.detail).toBeUndefined();
        });

        it("never lets an address, a parameter, a text or an identifier through", async () => {
            const payload = await emitAnalytics("analytics:web_vitals", {
                ...base,
                url: "https://shop.test/customer/account/?email=jane@example.com",
                text: "Jane Doe",
                customerId: 42,
                email: "jane@example.com",
            } as never);

            expect(JSON.stringify(payload)).not.toMatch(/shop\.test|jane|Jane|42|@/);
            expect(Object.keys(payload).sort()).toEqual(["metric", "navigation", "pageType", "rating", "schema", "value"]);
        });
    });
});
