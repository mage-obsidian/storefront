// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { customerSections } from "MageObsidian_ModernFrontend::js/customer-sections";
import { bool, shape, text, type Decoded } from "MageObsidian_ModernFrontend::js/payload";

const gateCart = shape({ isGuestCheckoutAllowed: bool(true) });

const gateCustomer = shape({ firstname: text("") });

export type GateCartSection = NonNullable<Decoded<typeof gateCart>>;

export type GateCustomerSection = NonNullable<Decoded<typeof gateCustomer>>;

const REFERER_ALPHABET: Record<string, string> = { "+": "-", "/": "_", "=": "~" };

export function requiresSignIn(cart: unknown, customer: unknown): boolean {
    return gateCart(cart)?.isGuestCheckoutAllowed === false && !gateCustomer(customer)?.firstname;
}

export function encodeReferer(url: string): string {
    return btoa(url).replace(/[+/=]/g, (char) => REFERER_ALPHABET[char]);
}

export function signInUrl(loginUrl: string, target: string): string {
    return `${loginUrl.replace(/\/?$/, "/")}referer/${encodeReferer(target)}/`;
}

export function checkoutDestination(checkoutUrl: string, loginUrl: string | undefined): string {
    if (!loginUrl) {
        return checkoutUrl;
    }
    const customerData = customerSections();
    return requiresSignIn(customerData.section("cart"), customerData.section("customer"))
        ? signInUrl(loginUrl, checkoutUrl)
        : checkoutUrl;
}
