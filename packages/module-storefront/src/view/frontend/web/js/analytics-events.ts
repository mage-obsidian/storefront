// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import events from 'MageObsidian_ModernFrontend::js/events';

export const ANALYTICS_SCHEMA_VERSION = 1 as const;

export const MAX_ANALYTICS_REPLAY_ENTRIES = 50;

export interface AnalyticsItem {
    id: string;
    sku: string;
    name: string;
    price: number;
    quantity: number;
    category?: string;
    variant?: string;
    index?: number;
    discount?: number;
}

export interface AnalyticsViewItemListEvent {
    schema: 1;
    currency: string;
    listId?: string;
    listName?: string;
    items: AnalyticsItem[];
}

export interface AnalyticsSelectItemEvent {
    schema: 1;
    currency: string;
    listId?: string;
    listName?: string;
    item: AnalyticsItem;
}

export interface AnalyticsAddToCartEvent {
    schema: 1;
    currency: string;
    value: number;
    items: AnalyticsItem[];
}

export interface AnalyticsRemoveFromCartEvent {
    schema: 1;
    currency: string;
    value: number;
    items: AnalyticsItem[];
}

export interface AnalyticsBeginCheckoutEvent {
    schema: 1;
    currency: string;
    value: number;
    coupon?: string;
    items: AnalyticsItem[];
}

export interface AnalyticsAddShippingInfoEvent {
    schema: 1;
    currency: string;
    value: number;
    shippingTier: string;
    coupon?: string;
    items: AnalyticsItem[];
}

export interface AnalyticsAddPaymentInfoEvent {
    schema: 1;
    currency: string;
    value: number;
    paymentType: string;
    coupon?: string;
    items: AnalyticsItem[];
}

export interface AnalyticsPurchaseEvent {
    schema: 1;
    transactionId: string;
    currency: string;
    value: number;
    tax: number;
    shipping: number;
    coupon?: string;
    items: AnalyticsItem[];
}

export interface AnalyticsViewPromotionEvent {
    schema: 1;
    promotionId?: string;
    promotionName?: string;
    creativeName?: string;
    creativeSlot?: string;
    items?: AnalyticsItem[];
}

export interface AnalyticsSelectPromotionEvent {
    schema: 1;
    promotionId?: string;
    promotionName?: string;
    creativeName?: string;
    creativeSlot?: string;
    items?: AnalyticsItem[];
}

export interface AnalyticsEventMap {
    'analytics:view_item_list': AnalyticsViewItemListEvent;
    'analytics:select_item': AnalyticsSelectItemEvent;
    'analytics:add_to_cart': AnalyticsAddToCartEvent;
    'analytics:remove_from_cart': AnalyticsRemoveFromCartEvent;
    'analytics:begin_checkout': AnalyticsBeginCheckoutEvent;
    'analytics:add_shipping_info': AnalyticsAddShippingInfoEvent;
    'analytics:add_payment_info': AnalyticsAddPaymentInfoEvent;
    'analytics:purchase': AnalyticsPurchaseEvent;
    'analytics:view_promotion': AnalyticsViewPromotionEvent;
    'analytics:select_promotion': AnalyticsSelectPromotionEvent;
}

declare module 'mage-obsidian/runtime/eventManager.ts' {
    interface StorefrontEventMap extends AnalyticsEventMap {}
}

export type AnalyticsEventName = keyof AnalyticsEventMap;

export const ANALYTICS_EVENTS: readonly AnalyticsEventName[] = [
    'analytics:view_item_list',
    'analytics:select_item',
    'analytics:add_to_cart',
    'analytics:remove_from_cart',
    'analytics:begin_checkout',
    'analytics:add_shipping_info',
    'analytics:add_payment_info',
    'analytics:purchase',
    'analytics:view_promotion',
    'analytics:select_promotion',
] as const;

export type AnalyticsInput<K extends AnalyticsEventName> = Omit<AnalyticsEventMap[K], 'schema'> & {
    schema?: 1;
};

export type AnalyticsEnvelope<K extends AnalyticsEventName = AnalyticsEventName> = {
    [E in AnalyticsEventName]: {
        readonly event: E;
        readonly payload: AnalyticsEventMap[E];
    };
}[K];

export type AnalyticsHandler = (envelope: AnalyticsEnvelope) => void | Promise<void>;

export interface OnAnalyticsOptions {
    replay?: boolean;
}

const replayLog: AnalyticsEnvelope[] = [];
let googleAnalyticsClaims = 0;

function sanitizeFinite(value: number, fallback = 0): number {
    return Number.isFinite(value) ? value : fallback;
}

function sanitizeOptionalString(value: string | undefined): string | undefined {
    return typeof value === 'string' && value !== '' ? value : undefined;
}

function sanitizeItem(item: AnalyticsItem): AnalyticsItem {
    const clean: AnalyticsItem = {
        id: String(item.id ?? ''),
        sku: String(item.sku ?? ''),
        name: String(item.name ?? ''),
        price: sanitizeFinite(item.price),
        quantity: sanitizeFinite(item.quantity, 1),
    };
    const category = sanitizeOptionalString(item.category);
    if (category !== undefined) {
        clean.category = category;
    }
    const variant = sanitizeOptionalString(item.variant);
    if (variant !== undefined) {
        clean.variant = variant;
    }
    if (typeof item.index === 'number' && Number.isFinite(item.index)) {
        clean.index = Math.trunc(item.index);
    }
    if (typeof item.discount === 'number' && Number.isFinite(item.discount)) {
        clean.discount = item.discount;
    }
    return Object.freeze(clean);
}

function sanitizeItems(items: readonly AnalyticsItem[]): AnalyticsItem[] {
    return Object.freeze(items.map(sanitizeItem)) as unknown as AnalyticsItem[];
}

function sanitizePayload<K extends AnalyticsEventName>(
    event: K,
    input: AnalyticsInput<K>,
): AnalyticsEventMap[K];
function sanitizePayload(
    event: AnalyticsEventName,
    input: unknown,
): AnalyticsEventMap[AnalyticsEventName] {
    switch (event) {
        case 'analytics:view_item_list': {
            const raw = input as AnalyticsInput<'analytics:view_item_list'>;
            const listId = sanitizeOptionalString(raw.listId);
            const listName = sanitizeOptionalString(raw.listName);
            const out: AnalyticsViewItemListEvent = {
                schema: ANALYTICS_SCHEMA_VERSION,
                currency: String(raw.currency ?? ''),
                ...(listId !== undefined ? { listId } : {}),
                ...(listName !== undefined ? { listName } : {}),
                items: sanitizeItems(raw.items ?? []),
            };
            return Object.freeze(out);
        }
        case 'analytics:select_item': {
            const raw = input as AnalyticsInput<'analytics:select_item'>;
            const listId = sanitizeOptionalString(raw.listId);
            const listName = sanitizeOptionalString(raw.listName);
            const out: AnalyticsSelectItemEvent = {
                schema: ANALYTICS_SCHEMA_VERSION,
                currency: String(raw.currency ?? ''),
                ...(listId !== undefined ? { listId } : {}),
                ...(listName !== undefined ? { listName } : {}),
                item: sanitizeItem(raw.item),
            };
            return Object.freeze(out);
        }
        case 'analytics:add_to_cart': {
            const raw = input as AnalyticsInput<'analytics:add_to_cart'>;
            const out: AnalyticsAddToCartEvent = {
                schema: ANALYTICS_SCHEMA_VERSION,
                currency: String(raw.currency ?? ''),
                value: sanitizeFinite(raw.value),
                items: sanitizeItems(raw.items ?? []),
            };
            return Object.freeze(out);
        }
        case 'analytics:remove_from_cart': {
            const raw = input as AnalyticsInput<'analytics:remove_from_cart'>;
            const out: AnalyticsRemoveFromCartEvent = {
                schema: ANALYTICS_SCHEMA_VERSION,
                currency: String(raw.currency ?? ''),
                value: sanitizeFinite(raw.value),
                items: sanitizeItems(raw.items ?? []),
            };
            return Object.freeze(out);
        }
        case 'analytics:begin_checkout': {
            const raw = input as AnalyticsInput<'analytics:begin_checkout'>;
            const coupon = sanitizeOptionalString(raw.coupon);
            const out: AnalyticsBeginCheckoutEvent = {
                schema: ANALYTICS_SCHEMA_VERSION,
                currency: String(raw.currency ?? ''),
                value: sanitizeFinite(raw.value),
                ...(coupon !== undefined ? { coupon } : {}),
                items: sanitizeItems(raw.items ?? []),
            };
            return Object.freeze(out);
        }
        case 'analytics:add_shipping_info': {
            const raw = input as AnalyticsInput<'analytics:add_shipping_info'>;
            const coupon = sanitizeOptionalString(raw.coupon);
            const out: AnalyticsAddShippingInfoEvent = {
                schema: ANALYTICS_SCHEMA_VERSION,
                currency: String(raw.currency ?? ''),
                value: sanitizeFinite(raw.value),
                shippingTier: String(raw.shippingTier ?? ''),
                ...(coupon !== undefined ? { coupon } : {}),
                items: sanitizeItems(raw.items ?? []),
            };
            return Object.freeze(out);
        }
        case 'analytics:add_payment_info': {
            const raw = input as AnalyticsInput<'analytics:add_payment_info'>;
            const coupon = sanitizeOptionalString(raw.coupon);
            const out: AnalyticsAddPaymentInfoEvent = {
                schema: ANALYTICS_SCHEMA_VERSION,
                currency: String(raw.currency ?? ''),
                value: sanitizeFinite(raw.value),
                paymentType: String(raw.paymentType ?? ''),
                ...(coupon !== undefined ? { coupon } : {}),
                items: sanitizeItems(raw.items ?? []),
            };
            return Object.freeze(out);
        }
        case 'analytics:purchase': {
            const raw = input as AnalyticsInput<'analytics:purchase'>;
            const coupon = sanitizeOptionalString(raw.coupon);
            const out: AnalyticsPurchaseEvent = {
                schema: ANALYTICS_SCHEMA_VERSION,
                transactionId: String(raw.transactionId ?? ''),
                currency: String(raw.currency ?? ''),
                value: sanitizeFinite(raw.value),
                tax: sanitizeFinite(raw.tax),
                shipping: sanitizeFinite(raw.shipping),
                ...(coupon !== undefined ? { coupon } : {}),
                items: sanitizeItems(raw.items ?? []),
            };
            return Object.freeze(out);
        }
        case 'analytics:view_promotion':
        case 'analytics:select_promotion': {
            const raw = input as AnalyticsInput<'analytics:view_promotion'>;
            const promotionId = sanitizeOptionalString(raw.promotionId);
            const promotionName = sanitizeOptionalString(raw.promotionName);
            const creativeName = sanitizeOptionalString(raw.creativeName);
            const creativeSlot = sanitizeOptionalString(raw.creativeSlot);
            const out: AnalyticsViewPromotionEvent = {
                schema: ANALYTICS_SCHEMA_VERSION,
                ...(promotionId !== undefined ? { promotionId } : {}),
                ...(promotionName !== undefined ? { promotionName } : {}),
                ...(creativeName !== undefined ? { creativeName } : {}),
                ...(creativeSlot !== undefined ? { creativeSlot } : {}),
                ...(Array.isArray(raw.items) ? { items: sanitizeItems(raw.items) } : {}),
            };
            return Object.freeze(out);
        }
    }
}

export async function emitAnalytics<K extends AnalyticsEventName>(
    event: K,
    payload: AnalyticsInput<K>,
): Promise<AnalyticsEventMap[K]> {
    const sanitized = sanitizePayload(event, payload);
    const envelope = Object.freeze({ event, payload: sanitized }) as AnalyticsEnvelope;
    replayLog.push(envelope);
    if (replayLog.length > MAX_ANALYTICS_REPLAY_ENTRIES) {
        replayLog.shift();
    }
    await events.dispatch(event, sanitized);
    return sanitized;
}

export function onAnalytics(
    handler: AnalyticsHandler,
    options: OnAnalyticsOptions = {},
): () => void {
    let active = true;
    const delivered = new WeakSet<object>();
    const snapshot = options.replay === true ? replayLog.slice() : [];
    let replaying = snapshot.length > 0;
    const queuedLive: AnalyticsEnvelope[] = [];

    const deliver = (envelope: AnalyticsEnvelope): void | Promise<void> => {
        if (!active || delivered.has(envelope.payload)) {
            return;
        }
        delivered.add(envelope.payload);
        return handler(envelope);
    };

    const releases = ANALYTICS_EVENTS.map((eventName) =>
        events.observe(eventName, (payload) => {
            if (!active) {
                return;
            }
            const envelope = { event: eventName, payload } as AnalyticsEnvelope;
            if (replaying) {
                queuedLive.push(envelope);
                return;
            }
            return deliver(envelope);
        }),
    );

    if (replaying) {
        for (const entry of snapshot) {
            if (!active) {
                break;
            }
            try {
                void deliver(entry);
            } catch {}
        }
        while (active && queuedLive.length > 0) {
            const next = queuedLive.shift();
            if (next) {
                try {
                    void deliver(next);
                } catch {}
            }
        }
        replaying = false;
    }

    return () => {
        if (!active) {
            return;
        }
        active = false;
        for (const release of releases) {
            try {
                release();
            } catch {}
        }
    };
}

export function onAnalyticsEvent<K extends AnalyticsEventName>(
    event: K,
    handler: (payload: AnalyticsEventMap[K]) => void | Promise<void>,
    options: OnAnalyticsOptions = {},
): () => void {
    return onAnalytics((envelope) => {
        if (envelope.event === event) {
            return handler(envelope.payload as AnalyticsEventMap[K]);
        }
    }, options);
}

export function claimGoogleAnalyticsConsumer(): () => void {
    googleAnalyticsClaims += 1;
    let released = false;
    return () => {
        if (!released) {
            released = true;
            googleAnalyticsClaims = Math.max(0, googleAnalyticsClaims - 1);
        }
    };
}

export function isGoogleAnalyticsConsumerClaimed(): boolean {
    return googleAnalyticsClaims > 0;
}

export function resetAnalyticsBus(): void {
    replayLog.length = 0;
    googleAnalyticsClaims = 0;
}
