// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import parity from "../../../../Test/Fixtures/money-parity.json";
import { DEFAULT_CURRENCY_FORMAT, formatCurrency } from "./currency";

describe("formatCurrency", () => {
    it("puts the amount where the placeholder is", () => {
        expect(formatCurrency("$%s", 12.5)).toBe("$12.50");
        expect(formatCurrency("%s €", 12.5)).toBe("12.50 €");
    });

    it("always renders two decimals", () => {
        expect(formatCurrency("$%s", 12)).toBe("$12.00");
        expect(formatCurrency("$%s", 12.005)).toBe("$12.01");
        expect(formatCurrency("$%s", 0)).toBe("$0.00");
    });

    it("treats a missing amount as zero", () => {
        expect(formatCurrency("$%s", null)).toBe("$0.00");
        expect(formatCurrency("$%s", undefined)).toBe("$0.00");
    });

    it("accepts a numeric string, as the price maps from the server do", () => {
        expect(formatCurrency("$%s", "12.5")).toBe("$12.50");
    });

    it("falls back to the bare amount when the store ships no format", () => {
        expect(formatCurrency("", 12.5)).toBe("12.50");
        expect(formatCurrency(null, 12.5)).toBe("12.50");
        expect(formatCurrency(undefined, 12.5)).toBe("12.50");
        expect(DEFAULT_CURRENCY_FORMAT).toBe("%s");
    });

    it("replaces only the first placeholder, like Magento's own format", () => {
        expect(formatCurrency("%s of %s", 3)).toBe("3.00 of %s");
    });
});

describe("formatCurrency with a currency format", () => {
    const usd = { precision: 2, decimalSymbol: ".", groupSymbol: ",", groupLength: 3, pattern: "$%s" };

    it("groups the thousands and pads the decimals", () => {
        expect(formatCurrency(usd, 1234567.5)).toBe("$1,234,567.50");
        expect(formatCurrency(usd, 0)).toBe("$0.00");
    });

    it("puts the sign in front of the whole pattern", () => {
        expect(formatCurrency(usd, -1234.5)).toBe("-$1,234.50");
    });

    it("places the sign where the pattern asks for it", () => {
        expect(formatCurrency({ ...usd, pattern: "$ {sign}%s" }, -5)).toBe("$ -5.00");
        expect(formatCurrency({ ...usd, pattern: "$ {sign}%s" }, 5)).toBe("$ 5.00");
    });

    it("drops the decimal part when the currency has no decimals", () => {
        const yen = { ...usd, precision: 0, pattern: "\uffe5%s" };
        expect(formatCurrency(yen, 1234.6)).toBe("\uffe51,235");
        expect(formatCurrency(yen, "1234.4")).toBe("\uffe51,234");
    });

    it("honours the group length and a missing grouping", () => {
        expect(formatCurrency({ ...usd, groupLength: 2 }, 123456)).toBe("$12,34,56.00");
        expect(formatCurrency({ ...usd, groupLength: 0 }, 123456)).toBe("$123456.00");
    });

    it("pads the integer part up to the required digits", () => {
        expect(formatCurrency({ ...usd, integerRequired: 3 }, 5)).toBe("$005.00");
    });

    it("falls back to Magento's defaults for what the format leaves out", () => {
        expect(formatCurrency({}, 1234.5)).toBe("1,234.50");
        expect(formatCurrency({ pattern: "" }, 7)).toBe("7.00");
    });

    it("treats a missing or broken amount as zero", () => {
        expect(formatCurrency(usd, null)).toBe("$0.00");
        expect(formatCurrency(usd, undefined)).toBe("$0.00");
        expect(formatCurrency(usd, "abc")).toBe("$0.00");
        expect(formatCurrency(usd, Number.POSITIVE_INFINITY)).toBe("$0.00");
    });

    it("trims the padding a pattern leaves at its ends but keeps the one inside", () => {
        const brl = { ...usd, precision: 2, decimalSymbol: ",", groupSymbol: ".", pattern: "R$\u00a0%s" };
        expect(formatCurrency(brl, 1234.5)).toBe("R$\u00a01.234,50");
        expect(formatCurrency({ ...usd, pattern: " %s " }, 1)).toBe("1.00");
    });

    it("does not read a dollar sign in a symbol as a replacement token", () => {
        expect(formatCurrency({ ...usd, decimalSymbol: "$&" }, 1.5)).toBe("$1$&50");
    });

    it("keeps the legacy string pattern working next to the object form", () => {
        expect(formatCurrency("$%s", 1234.5)).toBe("$1234.50");
        expect(formatCurrency(usd, 1234.5)).toBe("$1,234.50");
    });
});

describe("formatCurrency parity with the server formatter", () => {
    for (const entry of parity.cases) {
        describe(`${entry.currency} in ${entry.locale}`, () => {
            for (const { amount, expected } of entry.amounts) {
                it(`formats ${amount} as ${JSON.stringify(expected)}`, () => {
                    expect(formatCurrency(entry.format, amount)).toBe(expected);
                });
            }
        });
    }
});
