// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
export const DEFAULT_CURRENCY_FORMAT = "%s";

const DEFAULT_PRECISION = 2;
const DEFAULT_GROUP_LENGTH = 3;
const DEFAULT_INTEGER_REQUIRED = 1;

export interface CurrencyFormat {
    code?: string;
    precision?: number;
    requiredPrecision?: number;
    decimalSymbol?: string;
    groupSymbol?: string;
    groupLength?: number;
    integerRequired?: number;
    pattern?: string;
}

const count = (value: unknown, fallback: number): number => {
    const parsed = Number(value);
    return value !== undefined && value !== null && Number.isFinite(parsed) && parsed >= 0
        ? Math.floor(parsed)
        : fallback;
};

const numeric = (amount: number | string | null | undefined): number => {
    const parsed = Number(amount ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
};

const group = (digits: string, length: number, symbol: string): string => {
    if (length < 1 || digits.length <= length) {
        return digits;
    }
    const head = digits.length % length;
    const parts: string[] = head ? [digits.slice(0, head)] : [];
    for (let at = head; at < digits.length; at += length) {
        parts.push(digits.slice(at, at + length));
    }
    return parts.join(symbol);
};

const formatWithMagentoRules = (format: CurrencyFormat, amount: number): string => {
    const precision = count(format.precision ?? format.requiredPrecision, DEFAULT_PRECISION);
    const integerRequired = count(format.integerRequired, DEFAULT_INTEGER_REQUIRED);
    const decimalSymbol = format.decimalSymbol ?? ".";
    const groupSymbol = format.groupSymbol ?? ",";
    const groupLength = count(format.groupLength, DEFAULT_GROUP_LENGTH);
    const pattern = format.pattern || DEFAULT_CURRENCY_FORMAT;

    const sign = amount < 0 ? "-" : "";
    const [whole, fraction = ""] = Math.abs(amount).toFixed(precision).split(".");
    const integer = group(whole.padStart(integerRequired, "0"), groupLength, groupSymbol);
    const number = precision > 0 ? integer + decimalSymbol + fraction : integer;

    const signed = pattern.includes("{sign}") ? pattern.replace("{sign}", sign) : sign + pattern;

    return signed.replace("%s", () => number).replace(/^\s+|\s+$/g, "");
};

export function formatCurrency(
    format: string | CurrencyFormat | null | undefined,
    amount: number | string | null | undefined,
): string {
    if (format !== null && typeof format === "object") {
        return formatWithMagentoRules(format, numeric(amount));
    }
    const template = typeof format === "string" && format !== "" ? format : DEFAULT_CURRENCY_FORMAT;
    return template.replace("%s", Number(amount ?? 0).toFixed(2));
}
