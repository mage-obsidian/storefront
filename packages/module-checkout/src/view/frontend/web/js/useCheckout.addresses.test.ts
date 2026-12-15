// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { setActivePinia, createPinia } from "pinia";
import { useCheckout, SHIPPING_SYNC_DEBOUNCE_MS } from "./useCheckout.ts";
import { __reset as resetEvents } from "MageObsidian_ModernFrontend::js/events";
import { reset as resetReCaptcha } from "MageObsidian_Storefront::js/recaptcha";

const REST = "https://shop.test/rest/default/V1/";
const FLATRATE = { carrier_code: "flatrate", method_code: "flatrate", carrier_title: "Flat Rate", available: true };
const SAVE_RESPONSE = { payment_methods: [{ code: "checkmo", title: "Check" }], totals: { grand_total: 39 } };
const ORDER_ID = 424242;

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

const GUEST = {
    isLoggedIn: false,
    customerEmail: "",
    restBaseUrl: REST,
    maskedCartId: "mask42",
    defaultCountry: "FR",
    currencyFormat: "$%s",
    successUrl: "https://shop.test/checkout/onepage/success/",
    quote: { items: [{ id: 1, name: "Bag", qty: 1, rowTotal: "$34.00" }], subtotal: "$34.00", grandTotal: "$34.00" },
};

function routedFetch() {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
        const path = String(url);
        const body = path.includes("estimate-shipping-methods")
            ? [FLATRATE]
            : path.includes("shipping-information")
              ? SAVE_RESPONSE
              : ORDER_ID;
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
    });
    globalThis.fetch = fetchMock;
    return fetchMock;
}

const bodyOf = (fetchMock: ReturnType<typeof routedFetch>, endpoint: string, index = -1) => {
    const calls = fetchMock.mock.calls.filter((call) => String(call[0]).includes(endpoint));
    return JSON.parse(calls.at(index)?.[1].body);
};

const callsTo = (fetchMock: ReturnType<typeof routedFetch>, endpoint: string) =>
    fetchMock.mock.calls.filter((call) => String(call[0]).includes(endpoint));

const settle = () => vi.advanceTimersByTimeAsync(SHIPPING_SYNC_DEBOUNCE_MS);

describe("useCheckout — address custom attributes", () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.restoreAllMocks();
        vi.useFakeTimers();
        resetEvents();
        resetReCaptcha();
        Object.defineProperty(window, "location", { value: { assign: vi.fn() }, writable: true });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    function guest() {
        const checkout = useCheckout();
        checkout.init(GUEST);
        checkout.email = "guest@shop.test";
        return checkout;
    }

    async function shipped(checkout: ReturnType<typeof guest>, customAttributes: Record<string, string> = {}) {
        checkout.shippingAddress = { ...COMPLETE, customAttributes };
        checkout.scheduleShippingSync();
        await settle();
    }

    it("sends the attributes with the rate estimate", async () => {
        const fetchMock = routedFetch();
        const checkout = guest();

        await shipped(checkout, { barrio: "Centro" });

        expect(bodyOf(fetchMock, "estimate-shipping-methods").address.custom_attributes).toEqual([
            { attribute_code: "barrio", value: "Centro" },
        ]);
    });

    it("sends the attributes on the shipping and billing address of shipping-information", async () => {
        const fetchMock = routedFetch();
        const checkout = guest();
        await shipped(checkout, { barrio: "Centro", tipo_documento: "RUT" });

        const { shipping_address, billing_address } = bodyOf(fetchMock, "shipping-information").addressInformation;
        const expected = [
            { attribute_code: "barrio", value: "Centro" },
            { attribute_code: "tipo_documento", value: "RUT" },
        ];
        expect(shipping_address.custom_attributes).toEqual(expected);
        expect(billing_address.custom_attributes).toEqual(expected);
    });

    it("sends the attributes of the billing address in payment-information", async () => {
        const fetchMock = routedFetch();
        const checkout = guest();
        await shipped(checkout, { barrio: "Centro" });
        checkout.selectPayment("checkmo");

        await checkout.placeOrder();

        expect(bodyOf(fetchMock, "/payment-information").billingAddress.custom_attributes).toEqual([
            { attribute_code: "barrio", value: "Centro" },
        ]);
    });

    it("sends a billing address of its own with its own attributes", async () => {
        const fetchMock = routedFetch();
        const checkout = guest();
        await shipped(checkout, { barrio: "Centro" });
        checkout.selectPayment("checkmo");
        checkout.sameAsShipping = false;
        checkout.billingAddress = { ...COMPLETE, city: "Lyon", customAttributes: { barrio: "Presqu'ile" } };

        await checkout.placeOrder();

        expect(bodyOf(fetchMock, "/payment-information").billingAddress).toMatchObject({
            city: "Lyon",
            custom_attributes: [{ attribute_code: "barrio", value: "Presqu'ile" }],
        });
    });

    it("sends the attributes when saving the payment information alone", async () => {
        const fetchMock = routedFetch();
        const checkout = guest();
        await shipped(checkout, { barrio: "Centro" });
        checkout.selectPayment("checkmo");

        await checkout.savePaymentInformation();

        expect(bodyOf(fetchMock, "set-payment-information").billingAddress.custom_attributes).toEqual([
            { attribute_code: "barrio", value: "Centro" },
        ]);
    });

    it("estimates the rates again when an attribute changes", async () => {
        const fetchMock = routedFetch();
        const checkout = guest();
        await shipped(checkout, { barrio: "Centro" });
        expect(callsTo(fetchMock, "estimate-shipping-methods")).toHaveLength(1);

        checkout.shippingAddress = { ...checkout.shippingAddress, customAttributes: { barrio: "Norte" } };
        checkout.scheduleShippingSync();
        await settle();

        expect(callsTo(fetchMock, "estimate-shipping-methods")).toHaveLength(2);
        expect(bodyOf(fetchMock, "estimate-shipping-methods").address.custom_attributes).toEqual([
            { attribute_code: "barrio", value: "Norte" },
        ]);
    });

    it("saves the shipping again when an attribute changes", async () => {
        const fetchMock = routedFetch();
        const checkout = guest();
        await shipped(checkout, { barrio: "Centro" });
        expect(callsTo(fetchMock, "shipping-information")).toHaveLength(1);

        checkout.shippingAddress = { ...checkout.shippingAddress, customAttributes: { barrio: "Norte" } };
        checkout.scheduleShippingSync();
        await settle();

        expect(callsTo(fetchMock, "shipping-information")).toHaveLength(2);
    });

    it("does not estimate again when the attributes are the same in another order", async () => {
        const fetchMock = routedFetch();
        const checkout = guest();
        await shipped(checkout, { barrio: "Centro", comuna: "7" });

        checkout.shippingAddress = { ...checkout.shippingAddress, customAttributes: { comuna: "7", barrio: "Centro" } };
        checkout.scheduleShippingSync();
        await settle();

        expect(callsTo(fetchMock, "estimate-shipping-methods")).toHaveLength(1);
    });

    it("does not estimate again for an attribute left blank", async () => {
        const fetchMock = routedFetch();
        const checkout = guest();
        await shipped(checkout, {});

        checkout.shippingAddress = { ...checkout.shippingAddress, customAttributes: { barrio: "  " } };
        checkout.scheduleShippingSync();
        await settle();

        expect(callsTo(fetchMock, "estimate-shipping-methods")).toHaveLength(1);
    });

    it("sends no attribute list for an address without any", async () => {
        const fetchMock = routedFetch();
        const checkout = guest();

        await shipped(checkout);

        expect(bodyOf(fetchMock, "estimate-shipping-methods").address).not.toHaveProperty("custom_attributes");
    });
});

describe("useCheckout — custom attributes that come with an address", () => {
    const PUBLIC_CONFIG = { restBaseUrl: REST, defaultCountry: "US" };
    const SAVED = {
        id: 20,
        label: "Ada, 12 Baker Street, Austin",
        isDefaultShipping: true,
        firstname: "Ada",
        lastname: "Lovelace",
        company: "",
        street: ["12 Baker Street"],
        city: "Austin",
        region: "Texas",
        regionId: 57,
        postcode: "78701",
        countryId: "US",
        telephone: "5125550142",
        customAttributes: { barrio: "Centro" },
    };
    const OTHER = { ...SAVED, id: 21, isDefaultShipping: false, customAttributes: [] };

    beforeEach(() => {
        setActivePinia(createPinia());
    });

    function seeded(shipping: unknown = { address: null, method: { carrier_code: "", method_code: "" }, email: "" }) {
        const checkout = useCheckout();
        checkout.initPublic(PUBLIC_CONFIG);
        checkout.applyPrivate({
            isLoggedIn: true,
            customerEmail: "ada@shop.test",
            maskedCartId: "",
            currencyFormat: "$%s",
            quote: { items: [], subtotal: "$0.00", grandTotal: "$0.00" },
            vault: [],
            addresses: [SAVED, OTHER],
            shipping,
        });
        return checkout;
    }

    it("copies the attributes of a saved address into the form", () => {
        const checkout = seeded();

        expect(checkout.shippingAddress.customAttributes).toEqual({ barrio: "Centro" });
    });

    it("does not let edits leak back into the saved address", () => {
        const checkout = seeded();
        checkout.shippingAddress.customAttributes!.barrio = "Norte";

        expect(checkout.savedAddresses[0].customAttributes).toEqual({ barrio: "Centro" });
    });

    it("copies the attributes into the billing address too", () => {
        const checkout = seeded();
        checkout.selectBillingAddress(20);

        expect(checkout.billingAddress.customAttributes).toEqual({ barrio: "Centro" });
    });

    it("leaves a saved address without attributes without any", () => {
        const checkout = seeded();
        checkout.selectAddress(21);

        expect(checkout.shippingAddress.customAttributes ?? {}).toEqual({});
    });

    it("restores the attributes of the address the quote already holds", () => {
        const checkout = seeded({
            address: { ...SAVED, id: undefined, customAttributes: { barrio: "Sur" } },
            method: { carrier_code: "flatrate", method_code: "flatrate" },
            email: "ada@shop.test",
        });

        expect(checkout.shippingAddress.customAttributes).toEqual({ barrio: "Sur" });
    });

    it("reads the attributes in Magento's list shape as well", () => {
        const checkout = seeded({
            address: { ...SAVED, customAttributes: [{ attribute_code: "comuna", value: "7" }] },
            method: { carrier_code: "flatrate", method_code: "flatrate" },
            email: "ada@shop.test",
        });

        expect(checkout.shippingAddress.customAttributes).toEqual({ comuna: "7" });
    });
});
