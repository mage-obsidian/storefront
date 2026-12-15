// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { withCookiesOff, NO_COOKIES_URL } from "../../../../Test/Js/cookiesOff.ts";
import { resetStore } from "mage-obsidian/runtime/store.ts";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useCart, getFormKey } from "./useCart.ts";
import { onAnalytics, resetAnalyticsBus, type AnalyticsEnvelope } from "./analytics-events.ts";
import { observeSectionMessages } from "./session-messages.ts";
import { onNotification } from "./notifications.ts";
import {
    __setSection,
    __setReloadResponse,
    __reset,
    reload,
} from "MageObsidian_ModernFrontend::js/customer-data";
import events, { dispatched, __reset as __resetEvents } from "MageObsidian_ModernFrontend::js/events";

// useCart reuses Magento's native session quote: POST to checkout/cart/add, then
// reload the cart section so the reactive count updates everywhere.
beforeEach(() => {
    __reset();
    __resetEvents();
    resetAnalyticsBus();
    resetStore();
    document.head.innerHTML = "";
    observeSectionMessages();
    // The provider seeds a form_key on import; clear it so a test that pins the
    // value is not reading a second cookie left over from that.
    document.cookie = "form_key=; max-age=0; path=/";
});
afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
});

describe("useCart", () => {
    it("reflects the cart section summary_count reactively", () => {
        __setSection("cart", { summary_count: 3 });

        const { count } = useCart();

        expect(count.value).toBe(3);
    });

    it("posts the add-to-cart form and reloads the cart section", async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true });
        vi.stubGlobal("fetch", fetchMock);
        document.body.innerHTML =
            '<form action="/checkout/cart/add" data-add-to-cart>' +
            '<input name="product" value="42"><input name="form_key" value="abc"></form>';
        const form = document.querySelector("form");

        const result = await useCart().addFromForm(form);

        expect(result.ok).toBe(true);
        expect(fetchMock).toHaveBeenCalledWith(
            expect.stringContaining("/checkout/cart/add"),
            expect.objectContaining({ method: "POST" }),
        );
        expect(reload.calls.at(-1)).toEqual([["cart", "messages"]]);
    });

    it("still reloads the cart when the request fails (so state stays consistent)", async () => {
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network")));
        document.body.innerHTML = '<form action="/checkout/cart/add" data-add-to-cart></form>';

        const result = await useCart().addFromForm(document.querySelector("form"));

        expect(result.ok).toBe(false);
        expect(reload.calls.at(-1)).toEqual([["cart", "messages"]]);
    });

    // Magento answers an AJAX add-to-cart through Cart::goBack(), which returns
    // HTTP 200 with a `{backUrl}` JSON even when the add failed — the reason lives
    // only in the message manager. Trusting `response.ok` would announce success
    // on every validation failure (a bad file extension, a missing required
    // option), so the verdict comes from the `messages` section instead.
    it("treats a 200 response carrying an error message as a failure", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
        __setReloadResponse({
            messages: {
                messages: [{ type: "error", text: "The file you uploaded has an invalid extension." }],
            },
        });
        document.body.innerHTML = '<form action="/checkout/cart/add" data-add-to-cart></form>';

        const result = await useCart().addFromForm(document.querySelector("form"));

        expect(result.ok).toBe(false);
        expect(result.message).toBe("The file you uploaded has an invalid extension.");
    });

    // Magento escapes its messages for HTML output; the toast renders text, so
    // the entities have to be resolved or the shopper reads "&#039;".
    it("decodes HTML entities in the message", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
        __setReloadResponse({
            messages: {
                messages: [{ type: "error", text: "The file &#039;art.txt&#039; has an invalid extension." }],
            },
        });
        document.body.innerHTML = '<form action="/checkout/cart/add" data-add-to-cart></form>';

        const result = await useCart().addFromForm(document.querySelector("form"));

        expect(result.message).toBe("The file 'art.txt' has an invalid extension.");
    });

    it("ignores non-error messages so a success notice stays a success", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
        __setReloadResponse({ messages: { messages: [{ type: "notice", text: "Heads up." }] } });
        document.body.innerHTML = '<form action="/checkout/cart/add" data-add-to-cart></form>';

        const result = await useCart().addFromForm(document.querySelector("form"));

        expect(result.ok).toBe(true);
        expect(result.message).toBeUndefined();
    });

    it("leaves the announcement to the caller, so a server message is not toasted twice", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
        const shown: string[] = [];
        const release = onNotification((event) => shown.push(event.message));
        __setReloadResponse({
            messages: {
                messages: [{ type: "success", text: "You added the hoodie to your shopping cart." }],
            },
        });
        document.body.innerHTML = '<form action="/checkout/cart/add" data-add-to-cart></form>';

        const result = await useCart().addFromForm(document.querySelector("form"));

        expect(result.ok).toBe(true);
        expect(shown).toEqual([]);

        release();
    });

    it("reads the form key from the cookie as a fallback", () => {
        document.cookie = "form_key=cookiekey; path=/";
        expect(getFormKey()).toBe("cookiekey");
    });

    it("adds a configurable product, expanding super_attribute into nested keys", async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true });
        vi.stubGlobal("fetch", fetchMock);
        document.cookie = "form_key=ck; path=/";

        const result = await useCart().addProduct({
            action: "/checkout/cart/add",
            product: 7,
            qty: 2,
            uenc: "ENC",
            superAttribute: { 93: 5, 144: 9 },
        });

        expect(result.ok).toBe(true);
        const body = fetchMock.mock.calls.at(-1)[1].body;
        expect(body.get("product")).toBe("7");
        expect(body.get("qty")).toBe("2");
        expect(body.get("uenc")).toBe("ENC");
        expect(body.get("super_attribute[93]")).toBe("5");
        expect(body.get("super_attribute[144]")).toBe("9");
        expect(body.get("form_key")).toBe("ck");
        expect(reload.calls.at(-1)).toEqual([["cart", "messages"]]);
    });

    it("updates a line item quantity via the sidebar endpoint and reloads the cart", async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true });
        vi.stubGlobal("fetch", fetchMock);
        document.cookie = "form_key=ck; path=/";

        const result = await useCart().updateItemQty(15, 3, "/checkout/sidebar/updateItemQty");

        expect(result.ok).toBe(true);
        const [action, init] = fetchMock.mock.calls.at(-1);
        expect(action).toBe("/checkout/sidebar/updateItemQty");
        expect(init.method).toBe("POST");
        expect(init.body.get("item_id")).toBe("15");
        expect(init.body.get("item_qty")).toBe("3");
        expect(init.body.get("form_key")).toBe("ck");
        expect(reload.calls.at(-1)).toEqual([["cart", "messages"]]);
    });

    it("removes a line item via the sidebar endpoint and reloads the cart", async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true });
        vi.stubGlobal("fetch", fetchMock);
        document.cookie = "form_key=ck; path=/";

        const result = await useCart().removeItem(15, "/checkout/sidebar/removeItem");

        expect(result.ok).toBe(true);
        const [action, init] = fetchMock.mock.calls.at(-1);
        expect(action).toBe("/checkout/sidebar/removeItem");
        expect(init.body.get("item_id")).toBe("15");
        expect(reload.calls.at(-1)).toEqual([["cart", "messages"]]);
    });

    it("still reloads the cart when a sidebar mutation fails", async () => {
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network")));
        document.cookie = "form_key=ck; path=/";

        const result = await useCart().removeItem(9, "/checkout/sidebar/removeItem");

        expect(result.ok).toBe(false);
        expect(reload.calls.at(-1)).toEqual([["cart", "messages"]]);
    });
});

// Every cart mutation funnels through post(), so the events are announced there
// rather than at each call site — these lock in that a listener sees the whole
// flow and can change it before it leaves.
describe("cart events", () => {
    function stubOk() {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
        document.cookie = "form_key=ck; path=/";
    }

    it("announces before and after around a successful add", async () => {
        stubOk();

        await useCart().addProduct({ action: "/checkout/cart/add", product: 42 });

        expect(dispatched.map((d) => d.event)).toEqual([
            "cart_add_before",
            "section_reload_after",
            "cart_add_after",
        ]);
        expect(dispatched.at(-1).data.result).toEqual({ ok: true });
    });

    it("hands the caller back what an after observer claimed", async () => {
        stubOk();
        events.observe("cart_add_after", (data) => {
            data.result.announced = true;
        });

        const result = await useCart().addProduct({ action: "/checkout/cart/add", product: 42 });

        expect(result).toEqual({ ok: true, announced: true });
    });

    it("names the operation for a sidebar mutation", async () => {
        stubOk();

        await useCart().updateItemQty(7, 3, "/checkout/sidebar/updateItemQty");

        expect(dispatched.map((d) => d.event)).toEqual([
            "cart_update_qty_before",
            "section_reload_after",
            "cart_update_qty_after",
        ]);
        expect(dispatched[0].data.operation).toBe("update_qty");
    });

    it("adds a failed event when the mutation did not succeed", async () => {
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network")));
        document.cookie = "form_key=ck; path=/";

        await useCart().removeItem(9, "/checkout/sidebar/removeItem");

        expect(dispatched.map((d) => d.event)).toEqual([
            "cart_remove_item_before",
            "section_reload_after",
            "cart_remove_item_after",
            "cart_remove_item_failed",
        ]);
    });

    it("lets a before observer rewrite the request", async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true });
        vi.stubGlobal("fetch", fetchMock);
        document.cookie = "form_key=ck; path=/";
        events.observe("cart_add_before", (data) => {
            data.action = "/custom/add";
            data.body.set("qty", "9");
        });

        await useCart().addProduct({ action: "/checkout/cart/add", product: 42 });

        const [action, init] = fetchMock.mock.calls.at(-1);
        expect(action).toBe("/custom/add");
        expect(init.body.get("qty")).toBe("9");
    });

    it("lets a before observer cancel without touching the network", async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal("fetch", fetchMock);
        document.cookie = "form_key=ck; path=/";
        events.observe("cart_add_before", (data) => {
            data.cancelled = true;
            data.message = "Out of stock in your region";
        });

        const result = await useCart().addProduct({ action: "/checkout/cart/add", product: 42 });

        expect(fetchMock).not.toHaveBeenCalled();
        expect(result).toEqual({ ok: false, message: "Out of stock in your region" });
        expect(dispatched.map((d) => d.event)).toEqual(["cart_add_before"]);
    });

    it("carries the form key it backfilled, so an observer sees the real body", async () => {
        stubOk();

        await useCart().addProduct({ action: "/checkout/cart/add", product: 42 });

        expect(dispatched[0].data.body.get("form_key")).toBe("ck");
    });
});

describe("optimistic add", () => {
    // The badge moves right after the `_before` observers ran, one microtask in.
    const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

    it("moves the badge before the server answers", async () => {
        __setSection("cart", { summary_count: 2 });
        let resolveFetch;
        globalThis.fetch = vi.fn(() => new Promise((resolve) => { resolveFetch = resolve; }));

        const cart = useCart();
        const pending = cart.addProduct({ action: "/checkout/cart/add/", product: 7, qty: 3 });
        await settled();

        expect(cart.count.value).toBe(5);

        resolveFetch({ ok: true, status: 200 });
        await pending;
    });

    it("counts one line when the badge counts lines rather than units", async () => {
        window.__MAGE_OBSIDIAN_UX__ = { optimistic: true, summaryCountsQty: false };
        __setSection("cart", { summary_count: 2 });
        let resolveFetch;
        globalThis.fetch = vi.fn(() => new Promise((resolve) => { resolveFetch = resolve; }));

        const cart = useCart();
        const pending = cart.addProduct({ action: "/checkout/cart/add/", product: 7, qty: 3 });
        await settled();

        expect(cart.count.value).toBe(3);

        resolveFetch({ ok: true, status: 200 });
        await pending;
        delete window.__MAGE_OBSIDIAN_UX__;
    });

    it("leaves the badge alone for a quantity change or a removal", async () => {
        __setSection("cart", { summary_count: 4 });
        let resolveFetch;
        globalThis.fetch = vi.fn(() => new Promise((resolve) => { resolveFetch = resolve; }));

        const cart = useCart();
        const pending = cart.removeItem(9, "/checkout/sidebar/removeItem/");
        await settled();

        expect(cart.count.value).toBe(4);

        resolveFetch({ ok: true, status: 200 });
        await pending;
    });

    it("says nothing when a before observer cancelled the add", async () => {
        __setSection("cart", { summary_count: 1 });
        events.observe("cart_add_before", (data) => {
            data.cancelled = true;
        });

        await useCart().addProduct({ action: "/checkout/cart/add/", product: 7, qty: 2 });
        await settled();

        expect(useCart().count.value).toBe(1);
    });
});

describe("useCart with cookies off", () => {
    it("sends the shopper to the no-cookies page and posts nothing", async () => {
        const off = withCookiesOff();
        const fetchMock = vi.fn();
        vi.stubGlobal("fetch", fetchMock);

        const result = await useCart().addRaw("https://shop.test/checkout/cart/add/", new FormData());

        expect(result.ok).toBe(false);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(off.visited).toEqual([NO_COOKIES_URL]);
        off.restore();
    });
});

describe("redirect to the cart after an add", () => {
    const CART_URL = "https://shop.test/checkout/cart/";
    let visited: string[];
    let original: Location;

    beforeEach(() => {
        visited = [];
        original = window.location;
        Object.defineProperty(window, "location", {
            value: { assign: (url: string) => visited.push(url), href: "https://shop.test/p.html", origin: "https://shop.test" },
            writable: true,
            configurable: true,
        });
        document.body.innerHTML = '<form action="/checkout/cart/add" data-add-to-cart></form>';
    });

    afterEach(() => {
        Object.defineProperty(window, "location", { value: original, writable: true, configurable: true });
    });

    const answer = (payload: unknown) =>
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(payload) }));

    it("follows the back url the core returns when the add succeeded", async () => {
        answer({ backUrl: CART_URL });

        const result = await useCart().addFromForm(document.querySelector("form"));

        expect(result.ok).toBe(true);
        expect(visited).toEqual([CART_URL]);
    });

    it("stays on the page when the core answers with something that is not an object", async () => {
        answer(null);

        await useCart().addFromForm(document.querySelector("form"));

        expect(visited).toEqual([]);
    });

    it("stays on the page when the core returned no back url", async () => {
        answer({});

        await useCart().addFromForm(document.querySelector("form"));

        expect(visited).toEqual([]);
    });

    it("stays on the page when the add failed", async () => {
        answer({ backUrl: CART_URL });
        __setReloadResponse({ messages: { messages: [{ type: "error", text: "Out of stock" }] } });

        const result = await useCart().addFromForm(document.querySelector("form"));

        expect(result.ok).toBe(false);
        expect(visited).toEqual([]);
    });

    it("does not follow a back url that leaves the store", async () => {
        answer({ backUrl: "https://elsewhere.test/checkout/cart/" });

        await useCart().addFromForm(document.querySelector("form"));

        expect(visited).toEqual([]);
    });

    it("does not navigate after a quantity change", async () => {
        answer({ backUrl: CART_URL });

        await useCart().updateItemQty(15, 2, "/checkout/sidebar/updateItemQty");

        expect(visited).toEqual([]);
    });

    it("tolerates a response without a body", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));

        const result = await useCart().addFromForm(document.querySelector("form"));

        expect(result.ok).toBe(true);
        expect(visited).toEqual([]);
    });
});

describe("saving the options of a wish list item", () => {
    const UPDATE_ACTION = "/wishlist/index/updateItemOptions/id/5/product/1/";
    const LIST_URL = "https://shop.test/wishlist/index/index/wishlist_id/20/";
    let visited: string[];
    let original: Location;

    beforeEach(() => {
        visited = [];
        original = window.location;
        Object.defineProperty(window, "location", {
            value: { assign: (url: string) => visited.push(url), href: "https://shop.test/p.html", origin: "https://shop.test" },
            writable: true,
            configurable: true,
        });
    });

    afterEach(() => {
        Object.defineProperty(window, "location", { value: original, writable: true, configurable: true });
    });

    const answerRedirected = (url: string, ok = true) =>
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok, redirected: true, url }));

    it("lands on the page the core redirected to, leaving its message for that page", async () => {
        answerRedirected(LIST_URL);

        const result = await useCart().addRaw(UPDATE_ACTION, new FormData());

        expect(result.ok).toBe(true);
        expect(visited).toEqual([LIST_URL]);
        expect(reload.calls).toEqual([]);
    });

    it("does not count the update as a product added to the cart", async () => {
        __setSection("cart", { summary_count: 3 });
        answerRedirected(LIST_URL);

        const cart = useCart();
        await cart.addRaw(UPDATE_ACTION, new FormData());

        expect(cart.count.value).toBe(3);
    });

    it("does not follow a redirect that leaves the store", async () => {
        answerRedirected("https://elsewhere.test/wishlist/");

        await useCart().addRaw(UPDATE_ACTION, new FormData());

        expect(visited).toEqual([]);
    });

    it("stays on the page when the redirected page failed to load", async () => {
        answerRedirected(LIST_URL, false);

        const result = await useCart().addRaw(UPDATE_ACTION, new FormData());

        expect(result.ok).toBe(false);
        expect(visited).toEqual([]);
    });

    it("does not follow the redirect of an ordinary add", async () => {
        answerRedirected("https://shop.test/customer/account/login/");

        await useCart().addRaw("/checkout/cart/add/product/1/", new FormData());

        expect(visited).toEqual([]);
    });
});

describe("useCart analytics emissions", () => {
    function seedCurrency(code = "EUR"): void {
        resetStore();
        document.head.innerHTML = `<script type="application/json" id="mage-obsidian-site-config">${JSON.stringify({
            version: 2,
            cookie: { domain: "", path: "/", lifetime: 3600, secure: false, sameSite: "lax" },
            websiteId: 1,
            storeId: 1,
            storeCode: "eu",
            baseUrl: "https://shop.test/",
            locale: "en_US",
            currency: { code, precision: 2, decimalSymbol: ".", groupSymbol: ",", groupLength: 3, pattern: "%s" },
            noCookiesUrl: "https://shop.test/cookie/index/noCookies/",
        })}</script>`;
    }

    it("emits analytics:add_to_cart and analytics:remove_from_cart in display currency", async () => {
        seedCurrency("EUR");
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
        document.cookie = "form_key=ck; path=/";

        const received: AnalyticsEnvelope[] = [];
        const off = onAnalytics((entry) => {
            received.push(entry);
        });

        __setSection("cart", { summary_count: 0, items: [] });
        __setReloadResponse({
            cart: {
                summary_count: 2,
                items: [
                    {
                        item_id: "15",
                        product_id: "42",
                        product_sku: "MH01-M-Gray",
                        product_name: "Chaz &amp; Co Hoodie",
                        product_price_value: 52,
                        qty: 2,
                        options: [
                            { label: "Size", value: "M" },
                            { label: "Color", value: "Gray" },
                        ],
                    },
                ],
            },
        });

        await useCart().addProduct({ action: "/checkout/cart/add", product: 42, qty: 2 });

        __setReloadResponse({
            cart: {
                summary_count: 0,
                items: [],
            },
        });

        await useCart().removeItem(15, "/checkout/sidebar/removeItem");

        expect(received).toEqual([
            {
                event: "analytics:add_to_cart",
                payload: {
                    schema: 1,
                    currency: "EUR",
                    value: 104,
                    items: [
                        {
                            id: "42",
                            sku: "MH01-M-Gray",
                            name: "Chaz & Co Hoodie",
                            price: 52,
                            quantity: 2,
                            variant: "M / Gray",
                        },
                    ],
                },
            },
            {
                event: "analytics:remove_from_cart",
                payload: {
                    schema: 1,
                    currency: "EUR",
                    value: 104,
                    items: [
                        {
                            id: "42",
                            sku: "MH01-M-Gray",
                            name: "Chaz & Co Hoodie",
                            price: 52,
                            quantity: 2,
                            variant: "M / Gray",
                        },
                    ],
                },
            },
        ]);

        off();
    });

    it("does not emit analytics:add_to_cart when Magento reports a validation error", async () => {
        seedCurrency("EUR");
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
        __setReloadResponse({
            messages: { messages: [{ type: "error", text: "Out of stock." }] },
        });
        document.body.innerHTML =
            '<form action="/checkout/cart/add" data-analytics-item=\'{"id":"42","sku":"SKU-42","name":"Bag","price":34}\'></form>';

        const received: AnalyticsEnvelope[] = [];
        const off = onAnalytics((entry) => {
            received.push(entry);
        });

        const result = await useCart().addFromForm(document.querySelector("form")!);

        expect(result.ok).toBe(false);
        expect(received).toEqual([]);
        off();
    });
});
