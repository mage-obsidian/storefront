// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, beforeEach, vi } from "vitest";
import { setActivePinia, createPinia } from "pinia";
import { useCheckout } from "./useCheckout.ts";
import { __reset as resetEvents } from "MageObsidian_ModernFrontend::js/events";

const CONFIG = {
    isLoggedIn: false,
    customerEmail: "",
    restBaseUrl: "https://shop.test/rest/default/V1/",
    maskedCartId: "mask42",
    defaultCountry: "US",
    currencyFormat: "$%s",
    successUrl: "https://shop.test/checkout/onepage/success/",
    quote: { items: [], subtotal: "$34.00", grandTotal: "$34.00" },
};

const TOTALS = {
    grand_total: 39,
    subtotal: 34,
    total_segments: [
        { code: "grand_total", title: "Grand Total", value: 39 },
        { code: "shipping", title: "Shipping", value: 0 },
        { code: "discount", title: "Discount", value: -5 },
        { code: "subtotal", title: "Subtotal", value: 34 },
    ],
};

const POLICY = {
    hidden: [],
    order: {},
    labels: { subtotal: "Items total" },
    displayZero: {},
    emphasised: ["grand_total"],
    showTax: true,
    definitions: {
        subtotal: { title: "Subtotal", displayZero: true, sortOrder: 100 },
        discount: { title: "Discount", displayZero: false, sortOrder: 200 },
        shipping: { title: "Shipping & Handling", displayZero: false, sortOrder: 400 },
        grand_total: { title: "Grand Total", displayZero: true, sortOrder: 900 },
    },
};

describe("useCheckout — the totals the summary shows", () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.restoreAllMocks();
        resetEvents();
    });

    async function withTotals(config: Record<string, unknown>) {
        globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve(TOTALS) });
        const checkout = useCheckout();
        checkout.init({ ...CONFIG, ...config });
        await checkout.refreshTotals();
        return checkout;
    }

    it("arranges the rows by the policy the server derived from pdf.xml", async () => {
        const checkout = await withTotals({ totalRowPolicy: POLICY });

        expect(checkout.totalRows.map((row) => row.code)).toEqual(["subtotal", "discount", "grand_total"]);
    });

    it("applies the store's own labels", async () => {
        const checkout = await withTotals({ totalRowPolicy: POLICY });

        expect(checkout.totalRows.find((row) => row.code === "subtotal")?.label).toBe("Items total");
    });

    it("marks the grand total as the emphasised row", async () => {
        const checkout = await withTotals({ totalRowPolicy: POLICY });

        expect(checkout.totalRows.map((row) => row.emphasised)).toEqual([false, false, true]);
    });

    it("shows the rows as Magento sent them when no policy came down", async () => {
        const checkout = await withTotals({});

        expect(checkout.totalRows.map((row) => row.code)).toEqual(["grand_total", "shipping", "discount", "subtotal"]);
    });
});
