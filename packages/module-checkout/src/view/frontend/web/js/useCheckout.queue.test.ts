// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, beforeEach, vi } from "vitest";
import { setActivePinia, createPinia } from "pinia";
import { nextTick } from "vue";
import { useCheckout, CheckoutStep } from "./useCheckout.ts";
import { __reset as resetEvents } from "MageObsidian_ModernFrontend::js/events";
import { reset as resetReCaptcha } from "MageObsidian_Storefront::js/recaptcha";

const CONFIG = {
    isLoggedIn: false,
    customerEmail: "",
    restBaseUrl: "https://shop.test/rest/default/V1/",
    maskedCartId: "mask42",
    defaultCountry: "US",
    currencyFormat: "$%s",
    successUrl: "https://shop.test/checkout/onepage/success/",
    quote: {
        items: [{ id: 1, name: "Joust Duffle Bag", qty: 1, rowTotal: "$34.00" }],
        subtotal: "$34.00",
        grandTotal: "$34.00",
    },
};

const COMPLETE = {
    firstname: "Ada",
    lastname: "Lovelace",
    company: "",
    street: ["1 Rue", ""],
    city: "Paris",
    region: "",
    regionId: null,
    postcode: "75001",
    countryId: "FR",
    telephone: "0102030405",
};

type Responder = (url: string, init: RequestInit) => unknown;

function deferred<T = unknown>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => {
        resolve = done;
    });
    return { promise, resolve };
}

function routeFetch(responder: Responder) {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    globalThis.fetch = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
        calls.push({ url: String(url), init });
        const body = await responder(String(url), init);
        if (body instanceof Error) {
            return { ok: false, status: 400, json: () => Promise.resolve({ message: body.message }) };
        }
        return { ok: true, status: 200, json: () => Promise.resolve(body) };
    });
    return calls;
}

const ended = (url: string, suffix: string) => url.endsWith(suffix);
const flush = async () => {
    for (let pass = 0; pass < 6; pass += 1) {
        await Promise.resolve();
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
};

function readyCheckout(config: Record<string, unknown> = {}) {
    const checkout = useCheckout();
    checkout.init({ ...CONFIG, ...config });
    checkout.email = "guest@shop.test";
    checkout.shippingAddress = { ...COMPLETE };
    return checkout;
}

describe("useCheckout — the quote mutation queue", () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.restoreAllMocks();
        resetEvents();
        resetReCaptcha();
        Object.defineProperty(window, "location", { value: { assign: vi.fn() }, writable: true });
    });

    it("runs mutations one at a time, in the order they were queued", async () => {
        const checkout = readyCheckout();
        const order: string[] = [];
        const gate = deferred();

        const first = checkout.runQuoteMutation(async () => {
            order.push("first:start");
            await gate.promise;
            order.push("first:end");
            return 1;
        });
        const second = checkout.runQuoteMutation(async () => {
            order.push("second");
            return 2;
        });
        await flush();

        expect(order).toEqual(["first:start"]);
        gate.resolve(undefined);

        expect(await first).toBe(1);
        expect(await second).toBe(2);
        expect(order).toEqual(["first:start", "first:end", "second"]);
    });

    it("hands each caller the result of its own task", async () => {
        const checkout = readyCheckout();

        const [a, b] = await Promise.all([
            checkout.runQuoteMutation(async () => "a"),
            checkout.runQuoteMutation(async () => "b"),
        ]);

        expect([a, b]).toEqual(["a", "b"]);
    });

    it("lets a failing mutation reject to its caller without blocking the ones behind it", async () => {
        const checkout = readyCheckout();

        const failing = checkout.runQuoteMutation(async () => {
            throw new Error("boom");
        });
        const following = checkout.runQuoteMutation(async () => "still runs");

        await expect(failing).rejects.toThrow("boom");
        expect(await following).toBe("still runs");
    });

    it("waits for everything queued, including what is queued while it waits", async () => {
        const checkout = readyCheckout();
        const gate = deferred();
        const done: string[] = [];

        void checkout.runQuoteMutation(async () => {
            await gate.promise;
            done.push("first");
            void checkout.runQuoteMutation(async () => {
                done.push("late");
            });
        });
        const drained = checkout.waitForQuoteMutations().then(() => done.slice());
        gate.resolve(undefined);

        expect(await drained).toEqual(["first", "late"]);
    });

    it("resolves at once when nothing is pending", async () => {
        const checkout = readyCheckout();

        await expect(checkout.waitForQuoteMutations()).resolves.toBeUndefined();
    });

    it("refreshes the quote after a mutation that asks for it", async () => {
        const calls = routeFetch((url) =>
            ended(url, "payment-information") ? { payment_methods: [], totals: { grand_total: 20 } } : true,
        );
        const checkout = readyCheckout();

        await checkout.runQuoteMutation(async () => "ok", { refresh: true });

        expect(calls.filter((call) => ended(call.url, "payment-information"))).toHaveLength(1);
        expect(checkout.quoteTotals.grand_total).toBe(20);
    });

    it("does not refresh the quote unless asked", async () => {
        const calls = routeFetch(() => true);
        const checkout = readyCheckout();

        await checkout.runQuoteMutation(async () => "ok");

        expect(calls).toHaveLength(0);
    });
});

describe("useCheckout — placing the order after the pending mutations", () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.restoreAllMocks();
        resetEvents();
        resetReCaptcha();
        Object.defineProperty(window, "location", { value: { assign: vi.fn() }, writable: true });
    });

    it("holds the order until a coupon in flight has landed", async () => {
        const couponGate = deferred();
        const calls = routeFetch(async (url, init) => {
            if (url.includes("/coupons/")) {
                await couponGate.promise;
                return true;
            }
            if (ended(url, "payment-information") && init.method === "GET") {
                return { payment_methods: [], totals: { grand_total: 30 } };
            }
            if (ended(url, "payment-information")) {
                return 777;
            }
            return true;
        });
        const checkout = readyCheckout();
        checkout.selectPayment("checkmo");

        const coupon = checkout.applyCoupon("SAVE10");
        await flush();
        const order = checkout.placeOrder();
        await flush();

        expect(calls.some((call) => call.init.method === "POST" && ended(call.url, "payment-information"))).toBe(false);

        couponGate.resolve(undefined);
        await coupon;

        expect(await order).toBe(777);
        const sequence = calls.map((call) => `${call.init.method} ${call.url.split("/").slice(-1)[0]}`);
        const couponIndex = sequence.findIndex((entry) => entry.startsWith("PUT SAVE10"));
        const orderIndex = sequence.indexOf("POST payment-information");
        expect(couponIndex).toBeGreaterThanOrEqual(0);
        expect(orderIndex).toBeGreaterThan(couponIndex);
    });

    it("holds the order until a payment method assignment has landed", async () => {
        const assignGate = deferred();
        const calls = routeFetch(async (url, init) => {
            if (ended(url, "selected-payment-method")) {
                await assignGate.promise;
                return true;
            }
            if (ended(url, "totals")) {
                return { grand_total: 34, total_segments: [] };
            }
            if (ended(url, "payment-information") && init.method === "POST") {
                return 888;
            }
            return true;
        });
        const checkout = readyCheckout();
        checkout.goToStep(CheckoutStep.Payment);
        checkout.selectPayment("checkmo");
        await nextTick();
        await flush();

        const order = checkout.placeOrder();
        await flush();
        expect(calls.some((call) => call.init.method === "POST" && ended(call.url, "payment-information"))).toBe(false);

        assignGate.resolve(undefined);

        expect(await order).toBe(888);
    });

    it("places the order when nothing is pending", async () => {
        routeFetch((url) => (ended(url, "payment-information") ? 555 : true));
        const checkout = readyCheckout();
        checkout.selectPayment("checkmo");

        expect(await checkout.placeOrder()).toBe(555);
    });
});

describe("useCheckout — refreshing the quote after a coupon", () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.restoreAllMocks();
        resetEvents();
        resetReCaptcha();
        Object.defineProperty(window, "location", { value: { assign: vi.fn() }, writable: true });
    });

    const PAYMENT_INFORMATION = {
        payment_methods: [
            { code: "free", title: "No Payment Information Required" },
            { code: "checkmo", title: "Check" },
        ],
        totals: { grand_total: 0, total_segments: [{ code: "grand_total", title: "Grand Total", value: 0 }] },
    };

    const SHIPPED = { payment_methods: [{ code: "checkmo", title: "Check" }], totals: { grand_total: 34 } };

    const answering = (other: Responder): Responder => (url, init) =>
        ended(url, "shipping-information") ? SHIPPED : other(url, init);

    async function shippedCheckout() {
        const checkout = readyCheckout();
        checkout.selectedMethod = { carrier_code: "flatrate", method_code: "flatrate" };
        await checkout.saveShipping();
        expect(checkout.selectedPayment).toBe("checkmo");
        return checkout;
    }

    it("asks the quote for its payment information once the coupon is applied", async () => {
        const calls = routeFetch(answering((url) => (ended(url, "payment-information") ? PAYMENT_INFORMATION : true)));
        const checkout = await shippedCheckout();

        await checkout.applyCoupon("FREEBIE");

        const read = calls.find((call) => ended(call.url, "payment-information"));
        expect(read?.init.method).toBe("GET");
        expect(checkout.totalSegments.map((segment) => segment.code)).toEqual(["grand_total"]);
    });

    it("switches to the free method when the coupon takes the total to zero", async () => {
        routeFetch(answering((url) => (ended(url, "payment-information") ? PAYMENT_INFORMATION : true)));
        const checkout = await shippedCheckout();
        expect(checkout.selectedPayment).toBe("checkmo");

        await checkout.applyCoupon("FREEBIE");

        expect(checkout.paymentMethods.map((method) => method.code)).toEqual(["free", "checkmo"]);
        expect(checkout.selectedPayment).toBe("free");
    });

    it("keeps the selection when the total is above zero", async () => {
        routeFetch(
            answering((url) =>
                ended(url, "payment-information")
                    ? {
                          payment_methods: [{ code: "checkmo", title: "Check" }],
                          totals: { grand_total: 12, total_segments: [] },
                      }
                    : true,
            ),
        );
        const checkout = await shippedCheckout();

        await checkout.applyCoupon("SAVE10");

        expect(checkout.selectedPayment).toBe("checkmo");
    });

    it("does not switch to free when the quote does not offer it", async () => {
        routeFetch(
            answering((url) =>
                ended(url, "payment-information")
                    ? { payment_methods: [{ code: "checkmo", title: "Check" }], totals: { grand_total: 0, total_segments: [] } }
                    : true,
            ),
        );
        const checkout = await shippedCheckout();

        await checkout.applyCoupon("FREEBIE");

        expect(checkout.selectedPayment).toBe("checkmo");
    });

    it("never selects a withdrawn free method", async () => {
        routeFetch(answering((url) => (ended(url, "payment-information") ? PAYMENT_INFORMATION : true)));
        const checkout = await shippedCheckout();
        checkout.withdrawMethod("free");

        await checkout.applyCoupon("FREEBIE");

        expect(checkout.selectedPayment).toBe("checkmo");
    });

    it("falls back to the totals when the quote cannot answer payment information yet", async () => {
        const calls = routeFetch((url) => {
            if (ended(url, "payment-information")) {
                return new Error("The shipping address is missing");
            }
            if (ended(url, "totals")) {
                return { grand_total: 22, total_segments: [{ code: "discount", title: "Discount", value: -12 }] };
            }
            return true;
        });
        const checkout = readyCheckout();

        const ok = await checkout.applyCoupon("SAVE12");

        expect(ok).toBe(true);
        expect(calls.some((call) => ended(call.url, "/totals"))).toBe(true);
        expect(checkout.grandTotal).toBe("$22.00");
    });

    it("leaves the payment methods alone while the shipping is not saved", async () => {
        routeFetch(answering((url) => (ended(url, "payment-information") ? PAYMENT_INFORMATION : true)));
        const checkout = readyCheckout();

        await checkout.applyCoupon("FREEBIE");

        expect(checkout.paymentMethods).toEqual([]);
    });

    it("takes the free method away again when removing the coupon restores the total", async () => {
        let removed = false;
        routeFetch(
            answering((url, init) => {
                if (init.method === "DELETE") {
                    removed = true;
                    return true;
                }
                if (ended(url, "payment-information")) {
                    return removed
                        ? { payment_methods: [{ code: "checkmo", title: "Check" }], totals: { grand_total: 34, total_segments: [] } }
                        : PAYMENT_INFORMATION;
                }
                return true;
            }),
        );
        const checkout = await shippedCheckout();
        await checkout.applyCoupon("FREEBIE");
        expect(checkout.selectedPayment).toBe("free");

        await checkout.removeCoupon();
        await nextTick();

        expect(checkout.selectedPayment).toBe("checkmo");
    });

    it("refreshes on demand through the queue", async () => {
        const calls = routeFetch(answering((url) => (ended(url, "payment-information") ? PAYMENT_INFORMATION : true)));
        const checkout = await shippedCheckout();

        await checkout.refreshQuote();

        expect(calls.filter((call) => ended(call.url, "payment-information"))).toHaveLength(1);
        expect(checkout.selectedPayment).toBe("free");
    });
});

describe("useCheckout — saving the payment without placing the order", () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.restoreAllMocks();
        resetEvents();
        resetReCaptcha();
        Object.defineProperty(window, "location", { value: { assign: vi.fn() }, writable: true });
    });

    it("posts the payment method and billing address to set-payment-information", async () => {
        const calls = routeFetch(() => true);
        const checkout = readyCheckout();
        checkout.selectPayment("checkmo");
        checkout.declareMethodState("checkmo", { data: { reference: "42" } });

        const ok = await checkout.savePaymentInformation();

        expect(ok).toBe(true);
        const saved = calls.find((call) => ended(call.url, "set-payment-information"));
        expect(saved?.init.method).toBe("POST");
        const body = JSON.parse(String(saved?.init.body));
        expect(body.email).toBe("guest@shop.test");
        expect(body.paymentMethod).toEqual({ method: "checkmo", additional_data: { reference: "42" } });
        expect(body.billingAddress).toMatchObject({ city: "Paris", country_id: "FR" });
    });

    it("never places the order and never leaves the page", async () => {
        const calls = routeFetch(() => true);
        const checkout = readyCheckout();
        checkout.selectPayment("checkmo");

        await checkout.savePaymentInformation();

        expect(calls.some((call) => call.url.endsWith("/payment-information") && call.init.method === "POST")).toBe(false);
        expect(window.location.assign).not.toHaveBeenCalled();
    });

    it("reports the failure Magento gave", async () => {
        routeFetch((url) => (ended(url, "set-payment-information") ? new Error("Payment refused") : true));
        const checkout = readyCheckout();
        checkout.selectPayment("checkmo");

        expect(await checkout.savePaymentInformation()).toBe(false);
        expect(checkout.orderError).toBe("Payment refused");
    });

    it("does nothing without a selected method", async () => {
        const calls = routeFetch(() => true);
        const checkout = readyCheckout();

        expect(await checkout.savePaymentInformation()).toBe(false);
        expect(calls).toHaveLength(0);
    });

    it("refuses an incomplete billing address", async () => {
        const calls = routeFetch(() => true);
        const checkout = readyCheckout();
        checkout.selectPayment("checkmo");
        checkout.sameAsShipping = false;

        expect(await checkout.savePaymentInformation()).toBe(false);
        expect(checkout.orderError).toBe("The billing address is missing required details.");
        expect(calls.some((call) => ended(call.url, "set-payment-information"))).toBe(false);
    });

    it("waits for the queued mutations first", async () => {
        const gate = deferred();
        const calls = routeFetch(async (url) => {
            if (url.includes("/coupons/")) {
                await gate.promise;
            }
            return true;
        });
        const checkout = readyCheckout();
        checkout.selectPayment("checkmo");

        void checkout.applyCoupon("SAVE10");
        await flush();
        const saving = checkout.savePaymentInformation();
        await flush();
        expect(calls.some((call) => ended(call.url, "set-payment-information"))).toBe(false);

        gate.resolve(undefined);

        expect(await saving).toBe(true);
    });
});

describe("useCheckout — placing the order and letting the method take over", () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.restoreAllMocks();
        resetEvents();
        resetReCaptcha();
        Object.defineProperty(window, "location", { value: { assign: vi.fn() }, writable: true });
    });

    it("stays on the page when the caller asks for no redirect", async () => {
        routeFetch((url) => (ended(url, "payment-information") ? 99 : true));
        const checkout = readyCheckout();
        checkout.selectPayment("checkmo");

        const orderId = await checkout.placeOrder({ redirect: false });

        expect(orderId).toBe(99);
        expect(window.location.assign).not.toHaveBeenCalled();
    });

    it("still redirects by default", async () => {
        routeFetch((url) => (ended(url, "payment-information") ? 99 : true));
        const checkout = readyCheckout();
        checkout.selectPayment("checkmo");

        await checkout.placeOrder();

        expect(window.location.assign).toHaveBeenCalledWith("https://shop.test/checkout/onepage/success/");
    });

    it("refuses a method that took the action over unless the caller allows it", async () => {
        const calls = routeFetch((url) => (ended(url, "payment-information") ? 99 : true));
        const checkout = readyCheckout();
        checkout.selectPayment("gateway");
        checkout.declareMethodState("gateway", { takesOver: true });

        expect(await checkout.placeOrder()).toBeNull();
        expect(calls.some((call) => call.init.method === "POST" && call.url.endsWith("/payment-information"))).toBe(false);
    });

    it("lets the method that took over place the order itself", async () => {
        routeFetch((url) => (ended(url, "payment-information") ? 99 : true));
        const checkout = readyCheckout();
        checkout.selectPayment("gateway");
        checkout.declareMethodState("gateway", { takesOver: true });

        const orderId = await checkout.placeOrder({ redirect: false, allowTakeover: true });

        expect(orderId).toBe(99);
    });

    it("still honours a method that says it is not ready, even when it may take over", async () => {
        routeFetch(() => true);
        const checkout = readyCheckout();
        checkout.selectPayment("gateway");
        checkout.declareMethodState("gateway", { takesOver: true, ready: false, reason: "Enter your card" });

        expect(await checkout.placeOrder({ allowTakeover: true })).toBeNull();
        expect(checkout.orderError).toBe("Enter your card");
    });

    it("reports whether the selected method has taken over", () => {
        const checkout = readyCheckout();
        checkout.selectPayment("gateway");
        expect(checkout.selectedMethodTakesOver).toBe(false);

        checkout.declareMethodState("gateway", { takesOver: true });
        expect(checkout.selectedMethodTakesOver).toBe(true);
    });
});

describe("useCheckout — the headers a payment method may add to the order", () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.restoreAllMocks();
        resetEvents();
        resetReCaptcha();
        Object.defineProperty(window, "location", { value: { assign: vi.fn() }, writable: true });
    });

    function gatewayCheckout(headers: Record<string, string>, allowed: string[]) {
        const checkout = readyCheckout({
            paymentRenderers: { gateway: { component: "Acme_Gateway::payment/Gateway", placeOrderHeaders: allowed } },
        });
        checkout.selectPayment("gateway");
        checkout.declareMethodState("gateway", { headers });
        return checkout;
    }

    it("sends the headers the descriptor allows", async () => {
        const calls = routeFetch((url) => (ended(url, "payment-information") ? 1 : true));
        const checkout = gatewayCheckout({ "X-Idempotency-Key": "abc" }, ["X-Idempotency-Key"]);

        await checkout.placeOrder();

        const placed = calls.find((call) => call.init.method === "POST" && call.url.endsWith("/payment-information"));
        expect((placed?.init.headers as Record<string, string>)["X-Idempotency-Key"]).toBe("abc");
    });

    it("drops a header the descriptor did not allow", async () => {
        const calls = routeFetch((url) => (ended(url, "payment-information") ? 1 : true));
        const checkout = gatewayCheckout({ "X-Idempotency-Key": "abc", "X-Other": "no" }, ["X-Idempotency-Key"]);

        await checkout.placeOrder();

        const headers = calls.find((call) => call.init.method === "POST" && call.url.endsWith("/payment-information"))
            ?.init.headers as Record<string, string>;
        expect(headers["X-Other"]).toBeUndefined();
    });

    it("never lets a method set a reserved header, even when it declared it", async () => {
        const calls = routeFetch((url) => (ended(url, "payment-information") ? 1 : true));
        const checkout = gatewayCheckout(
            { Authorization: "Bearer x", "X-ReCaptcha": "forged", Cookie: "a=b" },
            ["Authorization", "X-ReCaptcha", "Cookie"],
        );

        await checkout.placeOrder();

        const headers = calls.find((call) => call.init.method === "POST" && call.url.endsWith("/payment-information"))
            ?.init.headers as Record<string, string>;
        expect(headers.Authorization).toBeUndefined();
        expect(headers.Cookie).toBeUndefined();
        expect(headers["X-ReCaptcha"]).toBeUndefined();
    });

    it("drops a value that could split the header", async () => {
        const calls = routeFetch((url) => (ended(url, "payment-information") ? 1 : true));
        const checkout = gatewayCheckout({ "X-Idempotency-Key": "abc\r\nX-Evil: 1" }, ["X-Idempotency-Key"]);

        await checkout.placeOrder();

        const headers = calls.find((call) => call.init.method === "POST" && call.url.endsWith("/payment-information"))
            ?.init.headers as Record<string, string>;
        expect(headers["X-Idempotency-Key"]).toBeUndefined();
    });

    it("keeps the scripts and header names the server sent, and nothing malformed", () => {
        const checkout = useCheckout();
        checkout.initPublic({
            paymentRenderers: {
                gateway: {
                    component: "Acme_Gateway::payment/Gateway",
                    scripts: [
                        { src: "https://js.gateway.test/sdk.js", integrity: "sha384-abc", required: true },
                        { src: "https://js.gateway.test/live.js", reason: "Dynamic SDK" },
                        { src: "https://js.gateway.test/bare.js" },
                        { reason: "no source" },
                    ],
                    placeOrderHeaders: ["X-Idempotency-Key", "bad header", 7],
                },
            },
        });

        expect(checkout.rendererFor("gateway")).toEqual({
            component: "Acme_Gateway::payment/Gateway",
            scripts: [
                { src: "https://js.gateway.test/sdk.js", required: true, integrity: "sha384-abc" },
                { src: "https://js.gateway.test/live.js", required: false, reason: "Dynamic SDK" },
            ],
            placeOrderHeaders: ["X-Idempotency-Key"],
        });
    });
});
