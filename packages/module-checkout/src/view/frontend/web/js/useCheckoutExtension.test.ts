// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, beforeEach, vi } from "vitest";
import { setActivePinia, createPinia } from "pinia";
import { useCheckout } from "./useCheckout.ts";
import { useCheckoutExtension } from "./useCheckoutExtension.ts";
import { __reset as resetSections, __setSection } from "MageObsidian_ModernFrontend::js/customer-data";
import { __reset as resetEvents } from "MageObsidian_ModernFrontend::js/events";

const CONFIG = {
    isLoggedIn: false,
    customerEmail: "",
    restBaseUrl: "https://shop.test/rest/default/V1/",
    maskedCartId: "mask42",
    defaultCountry: "US",
    currencyFormat: "$%s",
    successUrl: "https://shop.test/checkout/onepage/success/",
    quote: { items: [{ id: 1, name: "Bag", qty: 1, rowTotal: "$34.00" }], subtotal: "$34.00", grandTotal: "$34.00" },
};

function mockFetch(body: unknown = true) {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve(body) });
    globalThis.fetch = fetchMock;
    return fetchMock;
}

describe("useCheckoutExtension", () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.restoreAllMocks();
        resetSections();
        resetEvents();
    });

    function extension(slot = "checkout.slot.review") {
        const checkout = useCheckout();
        checkout.init(CONFIG);
        checkout.email = "guest@shop.test";
        return { checkout, extension: useCheckoutExtension(slot) };
    }

    it("shows the checkout state the extension needs", () => {
        const { checkout, extension: ext } = extension();
        checkout.selectPayment("gateway");

        expect(ext.state.email).toBe("guest@shop.test");
        expect(ext.state.items).toHaveLength(1);
        expect(ext.state.grandTotal).toBe("$34.00");
        expect(ext.state.selectedPayment).toBe("gateway");
        expect(ext.state.step).toBe("identification");
    });

    it("follows the store as it changes", () => {
        const { checkout, extension: ext } = extension();
        checkout.selectPayment("gateway");
        checkout.declareMethodState("gateway", { takesOver: true });

        expect(ext.state.takesOver).toBe(true);
    });

    it("is read-only: a write is refused and the store is untouched", () => {
        const { checkout, extension: ext } = extension();
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        (ext.state as { email: string }).email = "intruder@evil.test";
        (ext.state as { selectedPayment: string }).selectedPayment = "free";

        expect(checkout.email).toBe("guest@shop.test");
        expect(checkout.selectedPayment).toBe("");
        expect(ext.state.email).toBe("guest@shop.test");
        expect(warn).toHaveBeenCalled();
    });

    it("is read-only all the way down", () => {
        const { extension: ext } = extension();
        vi.spyOn(console, "warn").mockImplementation(() => undefined);

        (ext.state.items[0] as { name: string }).name = "Hacked";
        (ext.state.items as unknown[]).push({ id: 2 });

        expect(useCheckout().items).toHaveLength(1);
        expect(useCheckout().items[0].name).toBe("Bag");
    });

    it("hands the extension the queue, and refreshes the quote after its mutation", async () => {
        const fetchMock = mockFetch({ payment_methods: [], totals: { grand_total: 25 } });
        const { checkout, extension: ext } = extension();
        const order: string[] = [];

        const first = ext.runQuoteMutation(async () => {
            order.push("first");
            return "one";
        });
        const second = ext.runQuoteMutation(async () => {
            order.push("second");
            return "two";
        });

        expect(await first).toBe("one");
        expect(await second).toBe("two");
        expect(order).toEqual(["first", "second"]);
        expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("payment-information"))).toHaveLength(2);
        expect(checkout.quoteTotals.grand_total).toBe(25);
    });

    it("serialises its mutation with the store's own", async () => {
        const { checkout, extension: ext } = extension();
        mockFetch({ payment_methods: [], totals: { grand_total: 1 } });
        const order: string[] = [];
        let release!: () => void;
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });

        const own = checkout.runQuoteMutation(async () => {
            await gate;
            order.push("store");
        });
        const theirs = ext.runQuoteMutation(async () => {
            order.push("extension");
        });
        release();
        await Promise.all([own, theirs]);

        expect(order).toEqual(["store", "extension"]);
    });

    it("reads the private config of its own slot from the customer-data section", () => {
        __setSection("obsidian-checkout", {
            extensions: { "checkout.slot.review": { token: "abc" }, "other.slot": { token: "xyz" } },
        });
        const { extension: ext } = extension("checkout.slot.review");

        expect(ext.privateConfig.value).toEqual({ token: "abc" });
    });

    it("falls back to what the inlined config carried when the section has nothing for the slot", () => {
        const checkout = useCheckout();
        checkout.init({ ...CONFIG, extensions: { "checkout.slot.review": { token: "inlined" } } });
        const ext = useCheckoutExtension("checkout.slot.review");

        expect(ext.privateConfig.value).toEqual({ token: "inlined" });
    });

    it("prefers the section over the inlined config", () => {
        const checkout = useCheckout();
        checkout.init({ ...CONFIG, extensions: { "checkout.slot.review": { token: "inlined" } } });
        __setSection("obsidian-checkout", { extensions: { "checkout.slot.review": { token: "section" } } });
        const ext = useCheckoutExtension("checkout.slot.review");

        expect(ext.privateConfig.value).toEqual({ token: "section" });
    });

    it("has an empty private config when the section carries none for the slot", () => {
        __setSection("obsidian-checkout", { extensions: { "other.slot": { token: "xyz" } } });
        const { extension: ext } = extension("checkout.slot.review");

        expect(ext.privateConfig.value).toEqual({});
    });

    it("has an empty private config before the section arrives or when it is malformed", () => {
        const { extension: ext } = extension();
        expect(ext.privateConfig.value).toEqual({});

        __setSection("obsidian-checkout", { extensions: "nope" });
        expect(ext.privateConfig.value).toEqual({});

        __setSection("obsidian-checkout", { extensions: { "checkout.slot.review": ["list"] } });
        expect(ext.privateConfig.value).toEqual({});
    });

    it("follows the section as it reloads", () => {
        const { extension: ext } = extension();
        __setSection("obsidian-checkout", { extensions: { "checkout.slot.review": { token: "one" } } });
        expect(ext.privateConfig.value).toEqual({ token: "one" });

        __setSection("obsidian-checkout", { extensions: { "checkout.slot.review": { token: "two" } } });
        expect(ext.privateConfig.value).toEqual({ token: "two" });
    });

    it("keeps the private config read-only", () => {
        __setSection("obsidian-checkout", { extensions: { "checkout.slot.review": { token: "abc" } } });
        const { extension: ext } = extension();
        vi.spyOn(console, "warn").mockImplementation(() => undefined);

        (ext.privateConfig.value as { token: string }).token = "changed";

        expect(ext.privateConfig.value).toEqual({ token: "abc" });
    });

    it("lets the extension save the payment and place the order without leaving", async () => {
        const fetchMock = vi.fn().mockImplementation((url: string) =>
            Promise.resolve({
                ok: true,
                status: 200,
                json: () => Promise.resolve(String(url).endsWith("/payment-information") ? 321 : true),
            }),
        );
        globalThis.fetch = fetchMock;
        Object.defineProperty(window, "location", { value: { assign: vi.fn() }, writable: true });
        const { checkout, extension: ext } = extension();
        checkout.shippingAddress = {
            ...checkout.shippingAddress,
            firstname: "Ada",
            lastname: "Lovelace",
            street: ["1 Rue", ""],
            city: "Paris",
            postcode: "75001",
            countryId: "FR",
            telephone: "0102030405",
        };
        checkout.selectPayment("gateway");
        checkout.declareMethodState("gateway", { takesOver: true });

        expect(await ext.savePaymentInformation()).toBe(true);
        expect(await ext.placeOrder({ redirect: false, allowTakeover: true })).toBe(321);
        expect(window.location.assign).not.toHaveBeenCalled();
    });
});
