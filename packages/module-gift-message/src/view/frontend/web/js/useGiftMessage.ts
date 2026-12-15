// This file is part of the MageObsidian - GiftMessage project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { i18n, interpolate } from 'mage-obsidian/runtime/i18nCore.ts';
/**
 * `useGiftMessage` — thin wrapper over Magento's native gift-message REST
 * endpoints (the same ones the Knockout cart used). It resolves the cart path by
 * auth mode (logged-in → `carts/mine`, session-authenticated same-origin; guest
 * → `guest-carts/:maskedId`, authorised by possession of the masked id) so
 * callers never branch on it. Order-level messages post to `.../gift-message`;
 * per-item ones to `.../gift-message/:itemId`. A non-2xx response throws an Error
 * carrying Magento's message.
 */

export interface GiftMessageEndpoint {
    restBaseUrl: string;
    isLoggedIn: boolean;
    maskedCartId: string;
    labels?: GiftMessageLabels;
    extensionAttributes?: GiftMessageExtensionSeed;
}

export type GiftMessageExtensionAttributes = Record<string, unknown>;

export interface GiftMessageExtensionSeed {
    order?: GiftMessageExtensionAttributes;
    items?: Record<string, GiftMessageExtensionAttributes>;
}

export interface GiftMessageLabels {
    requestFailed?: string;
}

export interface GiftMessageData {
    sender: string;
    recipient: string;
    message: string;
    extension_attributes?: GiftMessageExtensionAttributes;
}

interface MagentoError {
    message?: string;
    parameters?: Record<string, string> | string[];
}

// Magento honours the customer session for the Web API only on XHR requests
// (CustomerSessionUserContext), so a logged-in `carts/mine` call without this
// header is rejected as guest. fetch does not set it; we must.
const JSON_HEADERS = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
};

export function useGiftMessage(endpoint: GiftMessageEndpoint) {
    const {
        restBaseUrl = '',
        isLoggedIn = false,
        maskedCartId = '',
        labels = {},
        extensionAttributes = {},
    } = endpoint || {};
    const preserved = new Map<string, GiftMessageExtensionAttributes>();
    if (extensionAttributes.order) {
        preserved.set('gift-message', extensionAttributes.order);
    }
    for (const [itemId, attributes] of Object.entries(extensionAttributes.items ?? {})) {
        preserved.set(`gift-message/${itemId}`, attributes);
    }
    const cartPath = isLoggedIn ? 'carts/mine' : `guest-carts/${maskedCartId}`;
    const requestFailed = (status: number): string =>
        labels.requestFailed === undefined
            ? i18n.$t('Gift message request failed (%1)', status)
            : interpolate(labels.requestFailed, [status]);

    async function post(path: string, data: GiftMessageData): Promise<boolean> {
        const attributes = data.extension_attributes ?? preserved.get(path);
        const giftMessage: GiftMessageData =
            attributes === undefined ? { ...data } : { ...data, extension_attributes: attributes };
        const response = await fetch(`${restBaseUrl}${cartPath}/${path}`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: JSON_HEADERS,
            body: JSON.stringify({ giftMessage }),
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok) {
            throw new Error(formatError(payload) || requestFailed(response.status));
        }
        if (attributes !== undefined) {
            preserved.set(path, attributes);
        }
        return true;
    }

    return {
        /** Save (or clear) the order-level gift message. */
        saveOrderMessage(data: GiftMessageData): Promise<boolean> {
            return post('gift-message', data);
        },
        /** Save (or clear) a cart item's gift message. */
        saveItemMessage(itemId: number | string, data: GiftMessageData): Promise<boolean> {
            return post(`gift-message/${itemId}`, data);
        },
    };
}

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

export default useGiftMessage;
