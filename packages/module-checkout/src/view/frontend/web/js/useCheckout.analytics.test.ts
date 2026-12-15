// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetStore } from "mage-obsidian/runtime/store.ts";
import { __reset as __resetCustomerData, __setSection } from "MageObsidian_ModernFrontend::js/customer-data";
import { __reset as __resetEvents } from "MageObsidian_ModernFrontend::js/events";
import {
    onAnalytics,
    resetAnalyticsBus,
    type AnalyticsEnvelope,
} from "MageObsidian_Storefront::js/analytics-events";
import { CheckoutStep, useCheckout } from "./useCheckout.ts";

const EUR_CHECKOUT_CONFIG = {
    isLoggedIn: false,
    customerEmail: "shopper@example.com",
    currencyCode: "EUR",
    restBaseUrl: "https://shop.test/rest/eu/V1/",
    maskedCartId: "mask-eu-1",
    defaultCountry: "DE",
    currencyFormat: "€%s",
    successUrl: "https://shop.test/checkout/onepage/success/",
    quote: {
        items: [
            {
                id: 15,
                sku: "24-MB01",
                name: "Joust Duffle Bag",
                qty: 2,
                rowTotal: "68.00",
                options: [{ label: "Color", value: "Black" }],
            },
        ],
        subtotal: "68.00",
        grandTotal: "68.00",
    },
};

function seedSiteCurrency(code = "EUR"): void {
    resetStore();
    document.head.innerHTML = `<script type="application/json" id="mage-obsidian-site-config">${JSON.stringify({
        version: 2,
        cookie: { domain: "", path: "/", lifetime: 3600, secure: false, sameSite: "lax" },
        websiteId: 1,
        storeId: 1,
        storeCode: "eu",
        baseUrl: "https://shop.test/",
        locale: "de_DE",
        currency: { code, precision: 2, decimalSymbol: ".", groupSymbol: ",", groupLength: 3, pattern: "€%s" },
        noCookiesUrl: "https://shop.test/cookie/index/noCookies/",
    })}</script>`;
}

beforeEach(() => {
    setActivePinia(createPinia());
    __resetEvents();
    __resetCustomerData();
    resetAnalyticsBus();
    resetStore();
    document.head.innerHTML = "";
    seedSiteCurrency("EUR");
});

afterEach(() => {
    vi.restoreAllMocks();
    resetStore();
    document.head.innerHTML = "";
});

describe("useCheckout analytics emissions", () => {
    it("emits begin_checkout, add_shipping_info, and add_payment_info in display currency without PII", async () => {
        __setSection("cart", {
            subtotalAmount: 68,
            items: [
                {
                    item_id: "15",
                    product_id: "12",
                    product_sku: "24-MB01",
                    product_price_value: 34,
                },
            ],
        });

        const received: AnalyticsEnvelope[] = [];
        const off = onAnalytics((entry) => {
            received.push(entry);
        });

        const checkout = useCheckout();
        checkout.init(EUR_CHECKOUT_CONFIG);
        await Promise.resolve();

        expect(received).toHaveLength(1);
        expect(received[0]).toEqual({
            event: "analytics:begin_checkout",
            payload: {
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
                        index: 0,
                        variant: "Black",
                    },
                ],
            },
        });

        const serializedFirst = JSON.stringify(received[0]);
        expect(serializedFirst).not.toContain("shopper@example.com");

        checkout.shippingAddress.firstname = "Ada";
        checkout.shippingAddress.lastname = "Lovelace";
        checkout.shippingAddress.street = ["742 Evergreen Terrace"];
        checkout.shippingAddress.city = "Berlin";
        checkout.shippingAddress.postcode = "10115";
        checkout.shippingAddress.countryId = "DE";
        checkout.shippingAddress.telephone = "+4912345678";
        checkout.selectMethod({
            carrier_code: "flatrate",
            method_code: "flatrate",
            carrier_title: "Flat Rate",
            method_title: "Fixed",
            available: true,
        });

        let callCount = 0;
        globalThis.fetch = vi.fn().mockImplementation(() => {
            callCount += 1;
            if (callCount === 1) {
                return Promise.resolve({
                    ok: true,
                    status: 200,
                    json: () =>
                        Promise.resolve({
                            payment_methods: [
                                { code: "checkmo", title: "Check / Money order" },
                                { code: "banktransfer", title: "Bank Transfer" },
                            ],
                            totals: {
                                grand_total: 73,
                                total_segments: [],
                            },
                        }),
                });
            }
            return Promise.resolve({
                ok: true,
                status: 200,
                json: () =>
                    Promise.resolve({
                        grand_total: 73,
                        total_segments: [],
                    }),
            });
        });

        const saved = await checkout.saveShipping();
        expect(saved).toBe(true);
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(checkout.step).toBe(CheckoutStep.Payment);
        expect(received.map((entry) => entry.event)).toEqual([
            "analytics:begin_checkout",
            "analytics:add_shipping_info",
            "analytics:add_payment_info",
        ]);

        expect(received[1]).toEqual({
            event: "analytics:add_shipping_info",
            payload: {
                schema: 1,
                currency: "EUR",
                value: 73,
                shippingTier: "Flat Rate - Fixed",
                items: [
                    {
                        id: "12",
                        sku: "24-MB01",
                        name: "Joust Duffle Bag",
                        price: 34,
                        quantity: 2,
                        index: 0,
                        variant: "Black",
                    },
                ],
            },
        });

        expect(received[2]).toEqual({
            event: "analytics:add_payment_info",
            payload: {
                schema: 1,
                currency: "EUR",
                value: 73,
                paymentType: "checkmo",
                items: [
                    {
                        id: "12",
                        sku: "24-MB01",
                        name: "Joust Duffle Bag",
                        price: 34,
                        quantity: 2,
                        index: 0,
                        variant: "Black",
                    },
                ],
            },
        });

        const allJson = JSON.stringify(received);
        expect(allJson).not.toContain("Ada");
        expect(allJson).not.toContain("Evergreen");
        expect(allJson).not.toContain("+4912345678");
        expect(allJson).not.toContain("shopper@example.com");

        off();
    });
});
