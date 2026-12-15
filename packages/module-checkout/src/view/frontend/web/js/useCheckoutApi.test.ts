// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createCheckoutApi } from "./useCheckoutApi.ts";
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";

const REST = "https://shop.test/rest/default/V1/";

function mockFetch(response = {}, ok = true, status = 200) {
    const fetchMock = vi.fn().mockResolvedValue({
        ok,
        status,
        json: () => Promise.resolve(response),
    });
    globalThis.fetch = fetchMock;
    return fetchMock;
}

describe("createCheckoutApi — auth-mode URL resolution", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it("routes a guest cart through guest-carts/:maskedId", async () => {
        const fetchMock = mockFetch({ ok: true });
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: false, maskedCartId: "mask42" });

        await api.setShippingInformation({ shipping_address: { city: "Porto" } });

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("https://shop.test/rest/default/V1/guest-carts/mask42/shipping-information");
        expect(init.method).toBe("POST");
        expect(init.credentials).toBe("same-origin");
        expect(JSON.parse(init.body)).toEqual({
            addressInformation: { shipping_address: { city: "Porto" } },
        });
    });

    it("routes a logged-in cart through carts/mine (no masked id)", async () => {
        const fetchMock = mockFetch({});
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: true, maskedCartId: "" });

        await api.getPaymentMethods();

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("https://shop.test/rest/default/V1/carts/mine/payment-methods");
        expect(init.method).toBe("GET");
        expect(init.body).toBeUndefined();
    });

    it("sends the X-Requested-With header so session auth holds for carts/mine", async () => {
        const fetchMock = mockFetch([]);
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: true });

        await api.estimateShippingMethods({ country_id: "US" });

        expect(fetchMock.mock.calls[0][1].headers["X-Requested-With"]).toBe("XMLHttpRequest");
    });

    it("sends the X-Requested-With header on root (non-cart) endpoints too", async () => {
        const fetchMock = mockFetch(true);
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: false, maskedCartId: "m" });

        await api.isEmailAvailable("buyer@shop.test");

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("https://shop.test/rest/default/V1/customers/isEmailAvailable");
        expect(init.headers["X-Requested-With"]).toBe("XMLHttpRequest");
    });

    it("wraps payloads under their REST envelope key", async () => {
        const fetchMock = mockFetch([]);
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: false, maskedCartId: "m" });

        await api.estimateShippingMethods({ country_id: "PT", postcode: "4000" });
        await api.setTotalsInformation({ address: {}, shipping_method_code: "flatrate" });

        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
            address: { country_id: "PT", postcode: "4000" },
        });
        expect(fetchMock.mock.calls[1][0]).toBe(
            "https://shop.test/rest/default/V1/guest-carts/m/totals-information"
        );
        expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
            addressInformation: { address: {}, shipping_method_code: "flatrate" },
        });
    });
});

describe("createCheckoutApi — coupons and totals", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it("applies a coupon via PUT coupons/{code}, url-encoding it", async () => {
        const fetchMock = mockFetch(true);
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: false, maskedCartId: "m" });

        await api.applyCoupon("SAVE 20");

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("https://shop.test/rest/default/V1/guest-carts/m/coupons/SAVE%2020");
        expect(init.method).toBe("PUT");
    });

    it("removes the coupon via DELETE coupons", async () => {
        const fetchMock = mockFetch(true);
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: true });

        await api.removeCoupon();

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("https://shop.test/rest/default/V1/carts/mine/coupons");
        expect(init.method).toBe("DELETE");
    });

    it("reads the totals via GET totals", async () => {
        const fetchMock = mockFetch({ grand_total: 64 });
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: true });

        await api.getTotals();

        expect(fetchMock.mock.calls[0][0]).toBe("https://shop.test/rest/default/V1/carts/mine/totals");
        expect(fetchMock.mock.calls[0][1].method).toBe("GET");
    });
});

describe("createCheckoutApi — errors", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it("throws Magento's interpolated error message on a non-2xx response", async () => {
        mockFetch({ message: 'The "%1" method is not available.', parameters: ["flatrate"] }, false, 400);
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: true });

        await expect(api.placeOrder({ paymentMethod: { method: "checkmo" } })).rejects.toThrow(
            'The "flatrate" method is not available.'
        );
    });

    it("falls back to a status message when the body is not JSON", async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: false,
            status: 500,
            json: () => Promise.reject(new Error("not json")),
        });
        globalThis.fetch = fetchMock;
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: true });

        await expect(api.getPaymentMethods()).rejects.toThrow("Checkout request failed (500)");
    });

    it("translates the status message of a failed cart request", async () => {
        mockFetch(null, false, 503);
        vi.spyOn(i18n, "$t").mockImplementation((phrase, ...args) => `[es] ${phrase} ${args.join(",")}`);
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: true });

        await expect(api.getPaymentMethods()).rejects.toThrow("[es] Checkout request failed (%1) 503");
    });

    it("translates the status message of a failed root request", async () => {
        mockFetch(null, false, 429);
        vi.spyOn(i18n, "$t").mockImplementation((phrase, ...args) => `[es] ${phrase} ${args.join(",")}`);
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: false, maskedCartId: "m" });

        await expect(api.isEmailAvailable("a@shop.test")).rejects.toThrow("[es] Checkout request failed (%1) 429");
    });

    it("uses the label the theme passes for a failed request", async () => {
        mockFetch(null, false, 500);
        const api = createCheckoutApi({
            restBaseUrl: REST,
            isLoggedIn: true,
            labels: { requestFailed: "Falló el pago (%1)" },
        });

        await expect(api.getPaymentMethods()).rejects.toThrow("Falló el pago (500)");
    });
});

describe("createCheckoutApi — payment information", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it("reads the payment methods and totals via GET payment-information", async () => {
        const fetchMock = mockFetch({ payment_methods: [], totals: {} });
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: false, maskedCartId: "mask42" });

        await api.getPaymentInformation();

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("https://shop.test/rest/default/V1/guest-carts/mask42/payment-information");
        expect(init.method).toBe("GET");
    });

    it("saves the payment through POST set-payment-information on a logged-in cart", async () => {
        const fetchMock = mockFetch(true);
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: true });

        await api.setPaymentInformation({ paymentMethod: { method: "checkmo" } });

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe("https://shop.test/rest/default/V1/carts/mine/set-payment-information");
        expect(init.method).toBe("POST");
        expect(JSON.parse(init.body)).toEqual({ paymentMethod: { method: "checkmo" } });
    });

    it("sends the extra headers a method declared along with the place-order challenge", async () => {
        const fetchMock = mockFetch(1);
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: true });

        await api.placeOrder({ paymentMethod: { method: "gateway" } }, "tok", { "X-Idempotency-Key": "abc" });

        const headers = fetchMock.mock.calls[0][1].headers;
        expect(headers["X-Idempotency-Key"]).toBe("abc");
        expect(headers["X-ReCaptcha"]).toBe("tok");
    });

    it("never lets an extra header replace the place-order challenge", async () => {
        const fetchMock = mockFetch(1);
        const api = createCheckoutApi({ restBaseUrl: REST, isLoggedIn: true });

        await api.placeOrder({}, "real", { "X-ReCaptcha": "forged" });

        expect(fetchMock.mock.calls[0][1].headers["X-ReCaptcha"]).toBe("real");
    });
});
