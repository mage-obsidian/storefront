// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { i18n, interpolate } from 'mage-obsidian/runtime/i18nCore.ts';
/**
 * `createCheckoutApi` — a thin wrapper over Magento's native checkout REST
 * endpoints, the same ones the Knockout one-page uses. It resolves the cart path
 * by auth mode (logged-in → `carts/mine`, authenticated by the PHP session
 * cookie same-origin; guest → `guest-carts/:maskedId`, authorised by possession
 * of the masked id) so callers never branch on it. All requests are same-origin
 * and JSON; a non-2xx response throws an Error carrying Magento's message.
 *
 * Stateless and Vue-free so it is unit-testable; the Pinia `useCheckout` store
 * wraps it with reactive step state.
 */

export interface CheckoutApiConfig {
    /** e.g. 'https://shop.test/rest/default/V1/' */
    restBaseUrl?: string;
    isLoggedIn?: boolean;
    /** guest cart id (ignored when logged in) */
    maskedCartId?: string;
    labels?: CheckoutApiLabels;
}

export interface CheckoutApiLabels {
    requestFailed?: string;
}

interface MagentoError {
    message?: string;
    parameters?: Record<string, string> | string[];
}

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

// Magento gates session-based customer auth for the Web API behind this header
// (Magento\Webapi\Model\Plugin\Authorization\CustomerSessionUserContext only
// honours the customer session on XHR requests). The legacy jQuery checkout got
// it for free; fetch does not set it, so a logged-in `carts/mine` call would be
// treated as a guest and rejected with "not authorized to access self".
const JSON_HEADERS = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
};

export function createCheckoutApi(config: CheckoutApiConfig) {
    const { restBaseUrl = '', isLoggedIn = false, maskedCartId = '', labels = {} } = config || {};
    const cartPath = isLoggedIn ? 'carts/mine' : `guest-carts/${maskedCartId}`;
    const requestFailed = (status: number): string =>
        labels.requestFailed === undefined
            ? i18n.$t('Checkout request failed (%1)', status)
            : interpolate(labels.requestFailed, [status]);

    /** Issue a same-origin JSON request against a cart-scoped endpoint. */
    async function request(
        method: HttpMethod,
        endpoint: string,
        body?: unknown,
        headers: Record<string, string> = {},
    ): Promise<unknown> {
        const response = await fetch(`${restBaseUrl}${cartPath}/${endpoint}`, {
            method,
            credentials: 'same-origin',
            headers: { ...JSON_HEADERS, ...headers },
            body: body === undefined ? undefined : JSON.stringify(body),
        });

        const payload = await response.json().catch(() => null);
        if (!response.ok) {
            throw new Error(formatError(payload) || requestFailed(response.status));
        }
        return payload;
    }

    /** Issue a same-origin JSON request against a non-cart-scoped endpoint. */
    async function rootRequest(method: HttpMethod, endpoint: string, body?: unknown): Promise<unknown> {
        const response = await fetch(`${restBaseUrl}${endpoint}`, {
            method,
            credentials: 'same-origin',
            headers: JSON_HEADERS,
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok) {
            throw new Error(formatError(payload as MagentoError | null) || requestFailed(response.status));
        }
        return payload;
    }

    return {
        /**
         * Whether the email has no existing account (true → free to check out as a
         * guest; false → an account exists and the shopper should sign in). Native
         * `customers/isEmailAvailable`, not cart-scoped.
         */
        isEmailAvailable(customerEmail: string, websiteId?: number) {
            const body: Record<string, unknown> = { customerEmail };
            if (websiteId !== undefined) {
                body.websiteId = websiteId;
            }
            return rootRequest('POST', 'customers/isEmailAvailable', body) as Promise<boolean>;
        },
        /**
         * Recalculate totals for a shipping address + method selection. The REST
         * envelope key is `addressInformation` (the name of the
         * TotalsInformationManagementInterface::calculate param), NOT
         * `totalsInformation` — a mismatch yields a 400.
         */
        setTotalsInformation(addressInformation: unknown) {
            return request('POST', 'totals-information', { addressInformation });
        },
        /** Available shipping methods (rates) for an address. */
        estimateShippingMethods(address: unknown) {
            return request('POST', 'estimate-shipping-methods', { address });
        },
        /** Persist the shipping address + method; returns payment methods + totals. */
        setShippingInformation(addressInformation: unknown) {
            return request('POST', 'shipping-information', { addressInformation });
        },
        /** Payment methods available for the cart. */
        getPaymentMethods() {
            return request('GET', 'payment-methods');
        },
        getTotals() {
            return request('GET', 'totals');
        },
        /** Payment methods and totals the quote offers right now. */
        getPaymentInformation() {
            return request('GET', 'payment-information');
        },
        /**
         * Save the payment method + billing address without placing the order, for
         * flows that confirm elsewhere first (3DS, a hosted page).
         */
        setPaymentInformation(payload: unknown, headers: Record<string, string> = {}) {
            return request('POST', 'set-payment-information', payload, headers);
        },
        /**
         * Assign the chosen payment method to the cart so the server recollects
         * totals with it. Methods whose price depends on how the shopper pays —
         * a surcharge, a tax on one tender, a payment-conditioned cart rule —
         * only surface in the summary once the cart carries the method.
         */
        setSelectedPaymentMethod(method: unknown) {
            return request('PUT', 'selected-payment-method', { method });
        },
        applyCoupon(code: string, reCaptchaToken = '') {
            return request(
                'PUT',
                `coupons/${encodeURIComponent(code)}`,
                undefined,
                reCaptchaToken ? { 'X-ReCaptcha': reCaptchaToken } : {},
            ) as Promise<boolean>;
        },
        removeCoupon() {
            return request('DELETE', 'coupons') as Promise<boolean>;
        },
        /**
         * Place the order: save payment + billing, returns the order id. A
         * reCAPTCHA token travels in the header Magento's REST validator reads,
         * not in the body — the body is the payment payload the platform parses.
         */
        placeOrder(payload: unknown, reCaptchaToken = '', extraHeaders: Record<string, string> = {}) {
            return request(
                'POST',
                'payment-information',
                payload,
                { ...extraHeaders, ...(reCaptchaToken ? { 'X-ReCaptcha': reCaptchaToken } : {}) },
            );
        },
    };
}

/**
 * Turn Magento's `{ message, parameters }` error shape into a readable string,
 * substituting `%1`/named placeholders.
 */
function formatError(payload: MagentoError | null): string {
    if (!payload || typeof payload.message !== 'string') {
        return '';
    }
    const params = payload.parameters;
    if (!params) {
        return payload.message;
    }
    return payload.message.replace(/%(\w+)/g, (match, key) => {
        if (Array.isArray(params)) {
            const value = params[Number(key) - 1];
            return value === undefined ? match : String(value);
        }
        return params[key] === undefined ? match : String(params[key]);
    });
}

export default createCheckoutApi;
