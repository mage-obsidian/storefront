// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
/**
 * `useCart` — thin add-to-cart action on top of the engine's `useCustomerData`
 * bridge. We deliberately reuse Magento's native session quote (POST to
 * `checkout/cart/add` with the form key) instead of a separate GraphQL/masked
 * cart, so the cart page, mini-cart and checkout (later waves) all see ONE cart.
 * After a successful add, Magento invalidates the `cart` section, so we reload
 * it — the reactive `count` (and everything else reading `section('cart')`)
 * updates everywhere, FPC-safe.
 */
import { requireCookies } from 'mage-obsidian/runtime/cookies.ts';
import { store } from 'mage-obsidian/runtime/store.ts';
import { customerSections } from 'MageObsidian_ModernFrontend::js/customer-sections';
import { derive } from 'MageObsidian_ModernFrontend::js/derived';
import events from 'MageObsidian_ModernFrontend::js/events';
import { list, num, shape, text, type Decoded } from 'MageObsidian_ModernFrontend::js/payload';
import { emitAnalytics, type AnalyticsItem } from 'MageObsidian_Storefront::js/analytics-events';
import {
    MutationPhase,
    mutationEvent,
    type MutationEvent,
    type MutationEventName,
} from 'mage-obsidian/runtime/mutationEvent.ts';
import { readUxRuntimeConfig } from 'mage-obsidian/runtime/uxConfig.ts';
import { getFormKey } from 'MageObsidian_Storefront::js/form-key-provider';
import {
    MESSAGES_SECTION,
    consumeLastBatch,
    firstErrorText,
    withSuppressedNotifications,
} from 'MageObsidian_Storefront::js/session-messages';

/** Outcome of a cart mutation; `message` carries Magento's own wording. */
export interface CartResult {
    ok: boolean;
    message?: string;
    announced?: boolean;
}

export const CART_DOMAIN = 'cart';

export const CartOperation = {
    Add: 'add',
    UpdateQty: 'update_qty',
    RemoveItem: 'remove_item',
} as const;

export type CartOperation = (typeof CartOperation)[keyof typeof CartOperation];

export type CartEvent = MutationEvent<CartOperation, CartResult>;

export type CartEventName = MutationEventName<typeof CART_DOMAIN, CartOperation>;

declare module 'mage-obsidian/runtime/eventManager.ts' {
    interface StorefrontEventMap extends Record<CartEventName, CartEvent> {}
}

const CART_SECTION = 'cart';
const SUMMARY_COUNT = 'summary_count';
const QTY_FIELD = 'qty';
const SAVED_ITEM_UPDATE = /\/wishlist\/index\/updateItemOptions\//;

/**
 * Read Magento's form key. Re-exported from the provider rather than reading the
 * cookie here, so a request never goes out with an empty key just because the
 * provider had not run yet — it creates the cookie on demand.
 */
export { getFormKey };

/**
 * Flatten a fields object into FormData, expanding one nested level into
 * `parent[child]` keys (how Magento expects `super_attribute[attrId]`).
 */
function toFormData(fields: Record<string, unknown>): FormData {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) {
        if (value === undefined || value === null) {
            continue;
        }
        if (typeof value === 'object') {
            for (const [childKey, childValue] of Object.entries(value)) {
                body.set(`${key}[${childKey}]`, String(childValue));
            }
        } else {
            body.set(key, String(value));
        }
    }
    return body;
}

function sameOriginUrl(url: string): string {
    try {
        const target = new URL(url, window.location.href);
        return target.origin === window.location.origin ? target.href : '';
    } catch {
        return '';
    }
}

const addAnswer = shape({ backUrl: text(null) });

const cartOptionValue = (value: unknown): string | string[] =>
    Array.isArray(value) ? list(text(''))(value) : text('')(value);

const cartLineAnalytics = shape({
    item_id: text(''),
    product_id: text(''),
    product_sku: text(''),
    product_name: text(''),
    product_price_value: num(null),
    product_price: text(''),
    qty: num(0),
    options: list(shape({ label: text(''), value: cartOptionValue })),
});

const cartSectionAnalytics = shape({
    items: list(cartLineAnalytics),
});

const formAnalyticsHint = shape({
    id: text(''),
    sku: text(''),
    name: text(''),
    price: num(0),
    quantity: num(1),
    category: text(''),
    variant: text(''),
});

type DecodedCartLine = NonNullable<Decoded<typeof cartLineAnalytics>>;

function roundMoney(amount: number): number {
    return Math.round(amount * 100) / 100;
}

function unescapeText(raw: string): string {
    if (!raw.includes('&') || typeof document === 'undefined') {
        return raw;
    }
    const textarea = document.createElement('textarea');
    textarea.innerHTML = raw;
    return textarea.value;
}

function parseFormattedMoney(raw: string): number {
    if (raw === '') {
        return 0;
    }
    const stripped = raw.replace(/<[^>]*>/g, '');
    const currencyCfg = store()?.currency;
    const decimal = currencyCfg?.decimalSymbol || '.';
    const group = currencyCfg?.groupSymbol || ',';
    const withoutGroup = group !== '' ? stripped.split(group).join('') : stripped;
    const normalized = decimal !== '.' ? withoutGroup.replace(decimal, '.') : withoutGroup;
    const match = normalized.match(/-?\d+(?:\.\d+)?/);
    const parsed = match ? Number(match[0]) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
}

function lineUnitPrice(line: DecodedCartLine): number {
    if (line.product_price_value !== null) {
        return roundMoney(line.product_price_value);
    }
    return roundMoney(parseFormattedMoney(line.product_price));
}

function lineVariant(line: DecodedCartLine): string | undefined {
    if (line.options.length === 0) {
        return undefined;
    }
    const parts = line.options
        .map((option) => (Array.isArray(option.value) ? option.value.join(', ') : option.value))
        .map((val) => val.replace(/<[^>]*>/g, '').trim())
        .filter((val) => val !== '');
    return parts.length > 0 ? parts.join(' / ') : undefined;
}

function toCartAnalyticsItem(line: DecodedCartLine, quantity: number): AnalyticsItem {
    const id = line.product_id || line.item_id || line.product_sku;
    const sku = line.product_sku || id;
    const variant = lineVariant(line);
    return {
        id,
        sku,
        name: unescapeText(line.product_name),
        price: lineUnitPrice(line),
        quantity,
        ...(variant !== undefined ? { variant } : {}),
    };
}

function snapshotCartLines(rawSection: unknown): Map<string, DecodedCartLine> {
    const decoded = cartSectionAnalytics(rawSection);
    const lines = new Map<string, DecodedCartLine>();
    for (const item of decoded?.items ?? []) {
        if (item.item_id !== '') {
            lines.set(item.item_id, item);
        }
    }
    return lines;
}

function readFormHint(form: HTMLFormElement): AnalyticsItem | null {
    const raw =
        form.getAttribute('data-analytics-item') ??
        form.closest?.('[data-analytics-item]')?.getAttribute('data-analytics-item') ??
        null;
    if (!raw) {
        return null;
    }
    try {
        const parsed = formAnalyticsHint(JSON.parse(raw));
        if (!parsed || (parsed.id === '' && parsed.sku === '' && parsed.name === '')) {
            return null;
        }
        return {
            id: parsed.id || parsed.sku,
            sku: parsed.sku || parsed.id,
            name: parsed.name,
            price: parsed.price,
            quantity: parsed.quantity > 0 ? parsed.quantity : 1,
            ...(parsed.category !== '' ? { category: parsed.category } : {}),
            ...(parsed.variant !== '' ? { variant: parsed.variant } : {}),
        };
    } catch {
        return null;
    }
}

async function emitCartMutationAnalytics(
    operation: CartOperation,
    body: FormData,
    beforeLines: Map<string, DecodedCartLine>,
    afterLines: Map<string, DecodedCartLine>,
    hint: AnalyticsItem | null = null,
): Promise<void> {
    const currency = store()?.currency.code ?? '';
    if (currency === '') {
        return;
    }

    if (operation === CartOperation.Add) {
        const added: AnalyticsItem[] = [];
        for (const [id, afterLine] of afterLines.entries()) {
            const delta = afterLine.qty - (beforeLines.get(id)?.qty ?? 0);
            if (delta > 0) {
                added.push(toCartAnalyticsItem(afterLine, delta));
            }
        }
        if (added.length === 0 && hint !== null) {
            const requestedQty = Math.max(1, Number(body.get(QTY_FIELD)) || hint.quantity || 1);
            added.push({ ...hint, quantity: requestedQty });
        }
        if (added.length > 0) {
            const value = roundMoney(added.reduce((sum, item) => sum + item.price * item.quantity, 0));
            await emitAnalytics('analytics:add_to_cart', { currency, value, items: added });
        }
        return;
    }

    if (operation === CartOperation.RemoveItem) {
        const requestedId = String(body.get('item_id') ?? '');
        const removed: AnalyticsItem[] = [];
        for (const [id, beforeLine] of beforeLines.entries()) {
            if (requestedId !== '' && id !== requestedId && beforeLines.has(requestedId)) {
                continue;
            }
            const nextQty = afterLines.get(id)?.qty ?? 0;
            const delta = beforeLine.qty - nextQty;
            if (delta > 0) {
                removed.push(toCartAnalyticsItem(beforeLine, delta));
            }
        }
        if (removed.length > 0) {
            const value = roundMoney(removed.reduce((sum, item) => sum + item.price * item.quantity, 0));
            await emitAnalytics('analytics:remove_from_cart', { currency, value, items: removed });
        }
        return;
    }

    if (operation === CartOperation.UpdateQty) {
        const added: AnalyticsItem[] = [];
        const removed: AnalyticsItem[] = [];
        for (const [id, afterLine] of afterLines.entries()) {
            const delta = afterLine.qty - (beforeLines.get(id)?.qty ?? 0);
            if (delta > 0) {
                added.push(toCartAnalyticsItem(afterLine, delta));
            }
        }
        for (const [id, beforeLine] of beforeLines.entries()) {
            const delta = beforeLine.qty - (afterLines.get(id)?.qty ?? 0);
            if (delta > 0) {
                removed.push(toCartAnalyticsItem(beforeLine, delta));
            }
        }
        if (added.length > 0) {
            const value = roundMoney(added.reduce((sum, item) => sum + item.price * item.quantity, 0));
            await emitAnalytics('analytics:add_to_cart', { currency, value, items: added });
        }
        if (removed.length > 0) {
            const value = roundMoney(removed.reduce((sum, item) => sum + item.price * item.quantity, 0));
            await emitAnalytics('analytics:remove_from_cart', { currency, value, items: removed });
        }
    }
}

async function readBackUrl(response: Response): Promise<string> {
    if (typeof response.json !== 'function') {
        return '';
    }
    try {
        const backUrl = addAnswer(await response.json())?.backUrl ?? null;
        return backUrl === null ? '' : sameOriginUrl(backUrl);
    } catch {
        return '';
    }
}

export function useCart() {
    const customerData = customerSections();
    const ux = readUxRuntimeConfig();

    const count = derive(() => Number(customerData.section(CART_SECTION)?.[SUMMARY_COUNT] ?? 0));

    /**
     * Move the badge before the server answers. No rollback: `post` always
     * reloads the `cart` section, and that authoritative value replaces this one
     * whether the add succeeded or not.
     */
    function projectAdd(body: FormData): void {
        const qty = Math.max(1, Number(body.get(QTY_FIELD)) || 1);
        customerData.patch(CART_SECTION, {
            [SUMMARY_COUNT]: count.value + (ux.summaryCountsQty ? qty : 1),
        });
    }

    /**
     * POST a prepared body to the add-to-cart endpoint and refresh the cart
     * section. Backfills the form key from the cookie if a cached page shipped
     * without it. Always reloads the sections afterwards so reactive state stays
     * consistent even on failure.
     *
     * The HTTP status alone cannot be trusted: Magento answers an AJAX cart
     * mutation through `Cart::goBack()`, which returns 200 with a `{backUrl}`
     * payload whether the mutation succeeded or threw — the reason is left in
     * the message manager. So the verdict comes from the `messages` section,
     * which we reload alongside `cart`, and its text is handed back to the
     * caller so the toast can say what actually went wrong.
     */
    async function post(
        operation: CartOperation,
        action: string,
        body: FormData,
        hint: AnalyticsItem | null = null,
    ): Promise<CartResult> {
        if (!requireCookies()) {
            return { ok: false };
        }
        if (!body.get('form_key')) {
            body.set('form_key', getFormKey());
        }

        const beforeLines = snapshotCartLines(customerData.section(CART_SECTION));
        const request = await events.dispatch(
            mutationEvent(CART_DOMAIN, operation, MutationPhase.Before),
            { operation, action, body, cancelled: false },
        );
        if (request.cancelled) {
            return { ok: false, message: request.message };
        }
        const updatesSavedItem = SAVED_ITEM_UPDATE.test(request.action);
        if (operation === CartOperation.Add && !updatesSavedItem) {
            projectAdd(request.body);
        }

        let ok = false;
        let backUrl = '';
        let landedOn = '';
        try {
            const response = await fetch(request.action, {
                method: 'POST',
                headers: { 'X-Requested-With': 'XMLHttpRequest' },
                body: request.body,
                credentials: 'same-origin',
            });
            ok = response.ok;
            backUrl = await readBackUrl(response);
            landedOn = response.redirected ? sameOriginUrl(response.url) : '';
        } catch {
            ok = false;
        }
        if (updatesSavedItem && ok && landedOn !== '') {
            window.location.assign(landedOn);
            return { ok: true };
        }
        await withSuppressedNotifications(() =>
            customerData.reload([CART_SECTION, MESSAGES_SECTION]),
        );
        const message = firstErrorText(consumeLastBatch());
        const result: CartResult = message ? { ok: false, message } : { ok };

        await events.dispatch(mutationEvent(CART_DOMAIN, operation, MutationPhase.After), {
            ...request,
            result,
        });
        if (!result.ok) {
            await events.dispatch(mutationEvent(CART_DOMAIN, operation, MutationPhase.Failed), {
                ...request,
                result,
            });
        } else {
            if (!updatesSavedItem) {
                const afterLines = snapshotCartLines(customerData.section(CART_SECTION));
                await emitCartMutationAnalytics(operation, request.body, beforeLines, afterLines, hint);
            }
            if (operation === CartOperation.Add && backUrl !== '') {
                window.location.assign(backUrl);
            }
        }

        return result;
    }

    /**
     * Add from a server-rendered add-to-cart form (simple/virtual/downloadable).
     */
    function addFromForm(form: HTMLFormElement): Promise<CartResult> {
        return post(CartOperation.Add, form.action, new FormData(form), readFormHint(form));
    }

    /**
     * Add a product by explicit fields — used by the configurable island, which
     * builds `super_attribute` from the chosen swatches.
     *
     * The form key is backfilled from the cookie by post() (kept fresh by the
     * form-key provider), so it is not threaded through here.
     */
    function addProduct({ action, product, qty = 1, uenc, superAttribute }: {
        action: string;
        product: number | string;
        qty?: number;
        uenc?: string;
        superAttribute?: Record<string, number | string>;
    }): Promise<CartResult> {
        return post(CartOperation.Add, action, toFormData({
            product,
            qty,
            uenc,
            super_attribute: superAttribute,
        }));
    }

    /**
     * Add from a pre-built FormData body — used by the configurable island when
     * the product also has custom options: it assembles super_attribute plus the
     * option fields (including file uploads, which need multipart) and posts the
     * lot. The form key is backfilled by post().
     */
    function addRaw(action: string, body: FormData): Promise<CartResult> {
        return post(CartOperation.Add, action, body);
    }

    /**
     * Change a line item's quantity from the mini-cart, via Magento's native
     * sidebar endpoint (which invalidates the `cart` section; we reload it so the
     * lines, subtotal and badge update reactively). The endpoint URL is provided
     * by the server (`checkout/sidebar/updateItemQty`) so store-code/secure-base
     * resolution stays correct.
     */
    function updateItemQty(itemId: number | string, qty: number | string, action: string): Promise<CartResult> {
        return post(CartOperation.UpdateQty, action, toFormData({ item_id: itemId, item_qty: qty }));
    }

    /**
     * Remove a line item from the mini-cart, via Magento's native sidebar
     * endpoint (`checkout/sidebar/removeItem`). Reloads the `cart` section after.
     */
    function removeItem(itemId: number | string, action: string): Promise<CartResult> {
        return post(CartOperation.RemoveItem, action, toFormData({ item_id: itemId }));
    }

    return { count, addFromForm, addProduct, addRaw, updateItemQty, removeItem };
}

export default useCart;
