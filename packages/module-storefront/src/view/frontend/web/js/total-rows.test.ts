// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect } from "vitest";
import { applyTotalRowPolicy, normalizeTotalRowPolicy, type PolicyRow } from "./total-rows.ts";

const DEFINITIONS = {
    subtotal: { title: "Subtotal", displayZero: true, sortOrder: 100 },
    discount: { title: "Discount", displayZero: false, sortOrder: 200 },
    tax: { title: "Tax", displayZero: false, sortOrder: 300 },
    shipping: { title: "Shipping & Handling", displayZero: false, sortOrder: 400 },
    grand_total: { title: "Grand Total", displayZero: true, sortOrder: 900 },
};

const policy = (overrides: Record<string, unknown> = {}) =>
    normalizeTotalRowPolicy({ definitions: DEFINITIONS, ...overrides });

const row = (code: string, amount: number | null, label = "", detail = false): PolicyRow => ({
    code,
    label,
    amount,
    detail,
});

const codes = (rows: PolicyRow[]) => rows.map((entry) => entry.code);

describe("normalizeTotalRowPolicy", () => {
    it("falls back to a policy that changes nothing", () => {
        const empty = normalizeTotalRowPolicy(undefined);

        expect(empty).toMatchObject({ hidden: [], order: {}, labels: {}, displayZero: {}, showTax: true, definitions: {} });
        expect(empty.emphasised).toEqual(["grand_total"]);
    });

    it("keeps what it can read and drops what it cannot", () => {
        const normalized = normalizeTotalRowPolicy({
            hidden: ["discount", 3],
            order: { shipping: 50, bad: "x" },
            labels: { subtotal: " Items ", grand_total: "" },
            displayZero: { shipping: true, tax: "yes" },
            showTax: false,
            definitions: { discount: { title: "Discount", displayZero: false, sortOrder: 200 }, broken: "x" },
        });

        expect(normalized.hidden).toEqual(["discount"]);
        expect(normalized.order).toEqual({ shipping: 50 });
        expect(normalized.labels).toEqual({ subtotal: "Items" });
        expect(normalized.displayZero).toEqual({ shipping: true });
        expect(normalized.showTax).toBe(false);
        expect(Object.keys(normalized.definitions)).toEqual(["discount"]);
    });
});

describe("applyTotalRowPolicy", () => {
    it("drops a zero row pdf.xml does not display at zero", () => {
        expect(codes(applyTotalRowPolicy([row("subtotal", 10), row("shipping", 0)], policy()))).toEqual(["subtotal"]);
    });

    it("keeps a zero row pdf.xml displays at zero", () => {
        expect(codes(applyTotalRowPolicy([row("subtotal", 0)], policy()))).toEqual(["subtotal"]);
    });

    it("lets the store force a zero row to show", () => {
        const rows = applyTotalRowPolicy([row("shipping", 0)], policy({ displayZero: { shipping: true } }));

        expect(codes(rows)).toEqual(["shipping"]);
    });

    it("lets the store hide a row", () => {
        expect(codes(applyTotalRowPolicy([row("discount", -5)], policy({ hidden: ["discount"] })))).toEqual([]);
    });

    it("leaves a zero tax row to the tax display setting", () => {
        expect(codes(applyTotalRowPolicy([row("tax", 0)], policy()))).toEqual(["tax"]);
    });

    it("leaves the tax rows out as a group when the store asks", () => {
        const rows = applyTotalRowPolicy(
            [row("subtotal", 10), row("tax", 2), row("tax_detail", 2, "VAT (20%)", true), row("fixed_tax", 1, "", true), row("grand_total", 13)],
            policy({ showTax: false }),
        );

        expect(codes(rows)).toEqual(["subtotal", "grand_total"]);
    });

    it("never filters a code nobody declared at zero", () => {
        expect(codes(applyTotalRowPolicy([row("store_credit", 0, "Store Credit")], policy()))).toEqual(["store_credit"]);
    });

    it("keeps a row that has no amount", () => {
        expect(codes(applyTotalRowPolicy([row("shipping", null)], policy()))).toEqual(["shipping"]);
    });

    it("labels from the store, then the row, then pdf.xml", () => {
        const rows = applyTotalRowPolicy(
            [row("subtotal", 1, "Subtotal"), row("discount", -1, "Welcome offer"), row("shipping", 1, "")],
            policy({ labels: { subtotal: "Items total" } }),
        );

        expect(rows.map((entry) => entry.label)).toEqual(["Items total", "Welcome offer", "Shipping & Handling"]);
    });

    it("keeps the order of rows nobody declared an order for", () => {
        expect(codes(applyTotalRowPolicy([row("store_credit", 1), row("rewards", 1)], policy()))).toEqual(["store_credit", "rewards"]);
    });

    it("orders the declared rows like pdf.xml", () => {
        const rows = applyTotalRowPolicy([row("grand_total", 12), row("subtotal", 10), row("shipping", 2)], policy());

        expect(codes(rows)).toEqual(["subtotal", "shipping", "grand_total"]);
    });

    it("leaves undeclared rows where they were while the declared ones are sorted around them", () => {
        const rows = applyTotalRowPolicy([row("grand_total", 12), row("store_credit", 1), row("subtotal", 10)], policy());

        expect(codes(rows)).toEqual(["subtotal", "store_credit", "grand_total"]);
    });

    it("lets the store reorder rows", () => {
        const rows = applyTotalRowPolicy(
            [row("subtotal", 10), row("shipping", 2), row("discount", -1)],
            policy({ order: { shipping: 50 } }),
        );

        expect(codes(rows)).toEqual(["shipping", "subtotal", "discount"]);
    });

    it("keeps the detail rows with the row they belong to when reordering", () => {
        const rows = applyTotalRowPolicy(
            [row("tax", 2), row("tax_detail", 1, "VAT", true), row("tax_detail", 1, "Levy", true), row("subtotal", 10)],
            policy(),
        );

        expect(codes(rows)).toEqual(["subtotal", "tax", "tax_detail", "tax_detail"]);
    });

    it("drops the details of a row it hides", () => {
        const rows = applyTotalRowPolicy(
            [row("tax", 2), row("tax_detail", 2, "VAT", true), row("subtotal", 10)],
            policy({ hidden: ["tax"] }),
        );

        expect(codes(rows)).toEqual(["subtotal"]);
    });

    it("emphasises the grand total and nothing else by default", () => {
        const rows = applyTotalRowPolicy([row("subtotal", 1), row("grand_total", 1)], policy());

        expect(rows.map((entry) => entry.emphasised)).toEqual([false, true]);
    });

    it("keeps every other key of a row", () => {
        const rows = applyTotalRowPolicy([{ ...row("subtotal", 1), extra: "kept" }], policy());

        expect(rows[0]).toMatchObject({ extra: "kept", detail: false });
    });

    it("does not mutate the rows it is given", () => {
        const original = [row("subtotal", 1, "Subtotal")];
        applyTotalRowPolicy(original, policy({ labels: { subtotal: "Items" } }));

        expect(original[0].label).toBe("Subtotal");
    });

    it("changes nothing for an empty policy", () => {
        const rows = [row("subtotal", 1, "Subtotal"), row("shipping", 0, "Shipping"), row("grand_total", 1, "Total")];

        expect(codes(applyTotalRowPolicy(rows, normalizeTotalRowPolicy({})))).toEqual(["subtotal", "shipping", "grand_total"]);
    });
});
