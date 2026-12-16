// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetStore } from "mage-obsidian/runtime/store.ts";
import events, { __reset as __resetEvents } from "MageObsidian_ModernFrontend::js/events";
import { onAnalytics, resetAnalyticsBus, type AnalyticsEnvelope } from "./analytics-events.ts";
import { bindAnalyticsDom, resetAnalyticsDom, scanAnalyticsDom, startAnalyticsDom } from "./analytics-dom.ts";

function setSiteCurrency(code = "USD"): void {
    resetStore();
    document.head.innerHTML = `<script type="application/json" id="mage-obsidian-site-config">${JSON.stringify({
        version: 2,
        cookie: { domain: "", path: "/", lifetime: 3600, secure: false, sameSite: "lax" },
        websiteId: 1,
        storeId: 1,
        storeCode: "default",
        baseUrl: "https://shop.test/",
        locale: "en_US",
        currency: { code, precision: 2, decimalSymbol: ".", groupSymbol: ",", groupLength: 3, pattern: "%s" },
        noCookiesUrl: "https://shop.test/cookie/index/noCookies/",
    })}</script>`;
}

interface MockObserverRecord {
    element: Element;
    trigger(isIntersecting?: boolean): void;
}

let observerRecords: MockObserverRecord[] = [];
let originalIntersectionObserver: typeof IntersectionObserver | undefined;

function installIntersectionObserverMock(): void {
    observerRecords = [];
    originalIntersectionObserver = (window as Window & { IntersectionObserver?: typeof IntersectionObserver })
        .IntersectionObserver;

    class FakeIntersectionObserver {
        private readonly callback: IntersectionObserverCallback;

        constructor(callback: IntersectionObserverCallback) {
            this.callback = callback;
        }

        observe(target: Element): void {
            observerRecords.push({
                element: target,
                trigger: (isIntersecting = true) => {
                    this.callback(
                        [{ target, isIntersecting } as IntersectionObserverEntry],
                        this as unknown as IntersectionObserver,
                    );
                },
            });
        }

        unobserve(): void {}

        disconnect(): void {}
    }

    (window as Window & { IntersectionObserver?: unknown }).IntersectionObserver = FakeIntersectionObserver;
}

beforeEach(() => {
    __resetEvents();
    resetAnalyticsBus();
    resetAnalyticsDom(document);
    document.head.innerHTML = "";
    document.body.innerHTML = "";
    setSiteCurrency("EUR");
    installIntersectionObserverMock();
});

afterEach(() => {
    resetAnalyticsDom(document);
    resetStore();
    (window as Window & { IntersectionObserver?: typeof IntersectionObserver }).IntersectionObserver =
        originalIntersectionObserver;
});

describe("analytics-dom", () => {
    it("emits view_item_list once when visible and select_item on card click", async () => {
        document.body.innerHTML = `
            <section data-analytics-list='{"listId":"category-4","listName":"Gear"}'>
                <article data-analytics-item='{"id":"12","sku":"24-MB01","name":"Joust Duffle Bag","price":34}'>
                    <a href="/joust-duffle-bag.html" id="bag-link">Joust Duffle Bag</a>
                </article>
                <article data-analytics-item='{"id":"14","sku":"24-WB04","name":"Push It Messenger Bag","price":45}'>
                    <a href="/push-it.html" id="messenger-link">Push It Messenger Bag</a>
                </article>
            </section>
        `;

        const received: AnalyticsEnvelope[] = [];
        const off = onAnalytics((entry) => {
            received.push(entry);
        });

        bindAnalyticsDom(document, document, window);
        expect(received).toHaveLength(0);
        expect(observerRecords).toHaveLength(1);

        observerRecords[0].trigger(true);
        scanAnalyticsDom(document, window);

        await Promise.resolve();
        expect(received).toHaveLength(1);
        expect(received[0]).toEqual({
            event: "analytics:view_item_list",
            payload: {
                schema: 1,
                currency: "EUR",
                listId: "category-4",
                listName: "Gear",
                items: [
                    { id: "12", sku: "24-MB01", name: "Joust Duffle Bag", price: 34, quantity: 1, index: 0 },
                    { id: "14", sku: "24-WB04", name: "Push It Messenger Bag", price: 45, quantity: 1, index: 1 },
                ],
            },
        });

        document.getElementById("messenger-link")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await Promise.resolve();

        expect(received).toHaveLength(2);
        expect(received[1]).toEqual({
            event: "analytics:select_item",
            payload: {
                schema: 1,
                currency: "EUR",
                listId: "category-4",
                listName: "Gear",
                item: {
                    id: "14",
                    sku: "24-WB04",
                    name: "Push It Messenger Bag",
                    price: 45,
                    quantity: 1,
                    index: 1,
                },
            },
        });

        off();
    });

    describe("card action controls", () => {
        function card(): void {
            document.body.innerHTML = `
                <section data-analytics-list='{"listId":"category-4","listName":"Gear"}'>
                    <article data-analytics-item='{"id":"12","sku":"24-MB01","name":"Joust Duffle Bag","price":34}'>
                        <a href="/joust-duffle-bag.html" id="card-link"><span id="card-title">Joust Duffle Bag</span></a>
                        <button type="button" data-wishlist-action id="wishlist"><i id="wishlist-icon"></i></button>
                        <button type="button" data-compare-action id="compare"></button>
                        <form data-add-to-cart action="/checkout/cart/add/"><button type="submit" id="submit"><i id="submit-icon"></i></button></form>
                        <form data-buy-form data-product-id="12"><button type="button" id="buy-button">Buy</button></form>
                    </article>
                </section>
            `;
        }

        function click(id: string): Promise<void> {
            document.getElementById(id)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
            return Promise.resolve();
        }

        it.each(["wishlist", "wishlist-icon", "compare", "submit", "submit-icon", "buy-button"])(
            "does not emit select_item for a click on %s",
            async (id) => {
                card();
                const received: AnalyticsEnvelope[] = [];
                const off = onAnalytics((entry) => {
                    received.push(entry);
                });
                bindAnalyticsDom(document, document, window);

                await click(id);

                expect(received.filter((entry) => entry.event === "analytics:select_item")).toHaveLength(0);
                off();
            },
        );

        it.each(["card-link", "card-title"])("still emits select_item for a click on %s", async (id) => {
            card();
            const received: AnalyticsEnvelope[] = [];
            const off = onAnalytics((entry) => {
                received.push(entry);
            });
            bindAnalyticsDom(document, document, window);

            await click(id);

            expect(received.map((entry) => entry.event)).toEqual(["analytics:select_item"]);
            off();
        });
    });

    it("emits view_promotion and select_promotion for declarative promotion containers", async () => {
        document.body.innerHTML = `
            <div data-analytics-list='{"promotionId":"promo-hero","promotionName":"Summer Sale","creativeName":"Hero","creativeSlot":"slot-1"}'>
                <a href="/sale" id="promo-cta" data-analytics-item='{"promotionId":"promo-hero","promotionName":"Summer Sale","creativeName":"Hero","creativeSlot":"slot-1"}'>Shop Sale</a>
            </div>
        `;

        const received: AnalyticsEnvelope[] = [];
        const off = onAnalytics((entry) => {
            received.push(entry);
        });

        bindAnalyticsDom(document, document, window);
        observerRecords[0].trigger(true);
        await Promise.resolve();

        document.getElementById("promo-cta")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await Promise.resolve();

        expect(received).toEqual([
            {
                event: "analytics:view_promotion",
                payload: {
                    schema: 1,
                    promotionId: "promo-hero",
                    promotionName: "Summer Sale",
                    creativeName: "Hero",
                    creativeSlot: "slot-1",
                },
            },
            {
                event: "analytics:select_promotion",
                payload: {
                    schema: 1,
                    promotionId: "promo-hero",
                    promotionName: "Summer Sale",
                    creativeName: "Hero",
                    creativeSlot: "slot-1",
                },
            },
        ]);

        off();
    });

    it("ignores malformed JSON in data-analytics-list and data-analytics-item without throwing", async () => {
        document.body.innerHTML = `
            <div data-analytics-list="{broken-json">
                <a href="/item" id="bad-card" data-analytics-item="{also-broken">Broken</a>
            </div>
            <script type="application/json" data-analytics-purchase>{not-valid-json</script>
        `;

        const received: AnalyticsEnvelope[] = [];
        const off = onAnalytics((entry) => {
            received.push(entry);
        });

        expect(() => bindAnalyticsDom(document, document, window)).not.toThrow();
        expect(() =>
            document.getElementById("bad-card")?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
        ).not.toThrow();

        await Promise.resolve();
        expect(received).toEqual([]);
        off();
    });

    it("decodes application/json purchase block on load and replays to late subscribers", async () => {
        document.body.innerHTML = `
            <script type="application/json" data-analytics-purchase>${JSON.stringify({
                schema: 1,
                transactionId: "000000987",
                currency: "EUR",
                value: 83.5,
                tax: 8.5,
                shipping: 5,
                coupon: "SAVE10",
                items: [
                    {
                        id: "12",
                        sku: "24-MB01",
                        name: "Joust Duffle Bag",
                        price: 35,
                        quantity: 2,
                        variant: "Black",
                        discount: 5,
                    },
                ],
            })}</script>
        `;

        bindAnalyticsDom(document, document, window);
        scanAnalyticsDom(document, window);
        await Promise.resolve();

        const replayed: AnalyticsEnvelope[] = [];
        const off = onAnalytics(
            (entry) => {
                replayed.push(entry);
            },
            { replay: true },
        );

        expect(replayed).toEqual([
            {
                event: "analytics:purchase",
                payload: {
                    schema: 1,
                    transactionId: "000000987",
                    currency: "EUR",
                    value: 83.5,
                    tax: 8.5,
                    shipping: 5,
                    coupon: "SAVE10",
                    items: [
                        {
                            id: "12",
                            sku: "24-MB01",
                            name: "Joust Duffle Bag",
                            price: 35,
                            quantity: 2,
                            variant: "Black",
                            index: 0,
                            discount: 5,
                        },
                    ],
                },
            },
        ]);

        off();
    });

    it("rescans newly swapped listing containers on listing_navigate_after without duplicating existing ones", async () => {
        document.body.innerHTML = `
            <div id="region">
                <section data-analytics-list='{"listId":"cat-1","listName":"Page 1"}'>
                    <article data-analytics-item='{"id":"1","sku":"S1","name":"One","price":10}'></article>
                </section>
            </div>
        `;

        const received: AnalyticsEnvelope[] = [];
        const off = onAnalytics((entry) => {
            received.push(entry);
        });

        bindAnalyticsDom(document, document, window);
        observerRecords[0].trigger(true);
        await Promise.resolve();

        await events.dispatch("listing_navigate_after", {
            operation: "navigate",
            cancelled: false,
            url: "https://shop.test/cat?p=1",
            result: ["products"],
        });
        expect(received).toHaveLength(1);

        const region = document.getElementById("region")!;
        region.innerHTML = `
            <section data-analytics-list='{"listId":"cat-1","listName":"Page 2"}'>
                <article data-analytics-item='{"id":"2","sku":"S2","name":"Two","price":20}'></article>
            </section>
        `;
        await events.dispatch("listing_navigate_after", {
            operation: "navigate",
            cancelled: false,
            url: "https://shop.test/cat?p=2",
            result: ["products"],
        });
        observerRecords[1].trigger(true);
        await Promise.resolve();

        expect(received).toHaveLength(2);
        expect(received[1].event === "analytics:view_item_list" && received[1].payload.listName).toBe("Page 2");
        off();
    });
});

describe("analytics-dom on a prepared page", () => {
    const purchaseBlock = `
        <script type="application/json" data-analytics-purchase>
            {"transactionId":"000000123","currency":"EUR","value":50,"items":[{"id":"12","sku":"24-MB01","name":"Joust Duffle Bag","price":50,"quantity":1}]}
        </script>
    `;

    afterEach(() => {
        Reflect.deleteProperty(document, "prerendering");
    });

    it("records nothing while the browser is still preparing the page", async () => {
        Object.defineProperty(document, "prerendering", { value: true, configurable: true });
        document.body.innerHTML = purchaseBlock;
        const received: AnalyticsEnvelope[] = [];
        const off = onAnalytics((entry) => {
            received.push(entry);
        });

        startAnalyticsDom(document);
        await Promise.resolve();

        expect(received).toHaveLength(0);
        off();
    });

    it("records once, when the visitor opens the page", async () => {
        Object.defineProperty(document, "prerendering", { value: true, configurable: true });
        document.body.innerHTML = purchaseBlock;
        const received: AnalyticsEnvelope[] = [];
        const off = onAnalytics((entry) => {
            received.push(entry);
        });

        startAnalyticsDom(document);
        Object.defineProperty(document, "prerendering", { value: false, configurable: true });
        document.dispatchEvent(new Event("prerenderingchange"));
        document.dispatchEvent(new Event("prerenderingchange"));
        await Promise.resolve();

        expect(received.map((entry) => entry.event)).toEqual(["analytics:purchase"]);
        off();
    });

    it("records at once on a page that was not prepared", async () => {
        document.body.innerHTML = purchaseBlock;
        const received: AnalyticsEnvelope[] = [];
        const off = onAnalytics((entry) => {
            received.push(entry);
        });

        startAnalyticsDom(document);
        await Promise.resolve();

        expect(received.map((entry) => entry.event)).toEqual(["analytics:purchase"]);
        off();
    });
});
