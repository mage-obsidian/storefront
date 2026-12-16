// This file is part of the MageObsidian - GoogleAnalytics project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { bool, map, shape, text, type Decoded } from "MageObsidian_ModernFrontend::js/payload";
import {
    claimGoogleAnalyticsConsumer,
    onAnalytics,
    type AnalyticsEnvelope,
    type AnalyticsItem,
} from "MageObsidian_Storefront::js/analytics-events";
import { consentFields, consentGate, type Consent } from "MageObsidian_Storefront::js/consent";
import { whenReady, type DeferUntil } from "MageObsidian_Storefront::js/deferred-scripts";

const ga4Section = shape({
    measurementId: text(""),
    src: text(""),
});

const adsSection = shape({
    conversionId: text(""),
    conversionLabel: text(""),
    src: text(""),
});

const consumerPayload = shape({
    consent: shape(consentFields),
    ga4: ga4Section,
    ads: adsSection,
});

const legacyScalar = (value: unknown): string | number | null =>
    typeof value === "string" || (typeof value === "number" && Number.isFinite(value)) ? value : null;

const legacyAdsPayload = shape({
    consent: shape(consentFields),
    src: text(""),
    dynamicValue: bool(false),
    sendCurrency: bool(false),
    variables: map(legacyScalar),
});

export type GoogleConsumerConfig = NonNullable<Decoded<typeof consumerPayload>>;
export type LegacyAdsConsumerConfig = NonNullable<Decoded<typeof legacyAdsPayload>>;

type Gtag = (...args: unknown[]) => void;
type Holder = Window & { dataLayer?: unknown[]; gtag?: Gtag };

const CONSUMER_SELECTOR = "[data-google-analytics-consumer]";
const LEGACY_ADS_SELECTOR = "[data-google-legacy-ads]";
const GTAG_BASE_URL = "https://www.googletagmanager.com/gtag/js?id=";

export const ALLOWED_GOOGLE_TAG_HOSTS: ReadonlySet<string> = new Set([
    "www.googletagmanager.com",
    "www.googleadservices.com",
    "googleads.g.doubleclick.net",
]);

export const LEGACY_CONVERSION_HOST = "www.googleadservices.com";

let mountedConsumers = new WeakSet<Element>();
let mountedLegacyConsumers = new WeakSet<Element>();
const activeTeardowns = new Set<() => void>();
let releaseClaim: (() => void) | null = claimGoogleAnalyticsConsumer();

function ensureClaimed(): void {
    if (releaseClaim === null) {
        releaseClaim = claimGoogleAnalyticsConsumer();
    }
}

export function permittedGoogleTagSource(src: string): string | null {
    try {
        const url = new URL(src);
        if (url.protocol !== "https:" || url.username !== "" || url.password !== "") {
            return null;
        }
        return ALLOWED_GOOGLE_TAG_HOSTS.has(url.host) ? url.href : null;
    } catch {
        return null;
    }
}

export function permittedGoogleConversionSource(src: string): string | null {
    try {
        const url = new URL(src);
        if (url.protocol !== "https:" || url.username !== "" || url.password !== "") {
            return null;
        }
        return url.host === LEGACY_CONVERSION_HOST ? url.href : null;
    } catch {
        return null;
    }
}

export function queueOf(view: Window = window): Gtag {
    const holder = view as Holder;
    holder.dataLayer = holder.dataLayer ?? [];
    const gtag: Gtag =
        holder.gtag ??
        function () {
            holder.dataLayer?.push(arguments);
        };
    holder.gtag = gtag;
    return gtag;
}

function startQueue(gtag: Gtag, view: Window): void {
    const started = ((view as Holder).dataLayer ?? []).some(
        (entry) => (entry as ArrayLike<unknown>)[0] === "js",
    );
    if (!started) {
        gtag("js", new Date());
    }
}

function fetchLibrary(doc: Document, src: string, asyncLoad = true): void {
    if (Array.from(doc.querySelectorAll("script")).some((script) => script.getAttribute("src") === src)) {
        return;
    }
    const script = doc.createElement("script");
    if (asyncLoad) {
        script.async = true;
    }
    script.src = src;
    doc.head.appendChild(script);
}

function resolveDeferUntil(element: Element): DeferUntil {
    const raw = element.getAttribute("data-until");
    return raw === "now" || raw === "idle" ? raw : "interaction";
}

function defaultConsent(consent: Consent | null | undefined): Consent | undefined {
    if (!consent) {
        return undefined;
    }
    return {
        isCookieRestrictionModeEnabled: consent.isCookieRestrictionModeEnabled,
        currentWebsite: consent.currentWebsite,
        cookieName: consent.cookieName,
    };
}

export function mapGa4Items(
    items: readonly AnalyticsItem[],
    listContext?: { listId?: string; listName?: string },
): Record<string, unknown>[] {
    return items.map((item) => {
        const mapped: Record<string, unknown> = {
            item_id: item.sku || item.id,
            item_name: item.name,
            price: item.price,
            quantity: item.quantity,
        };
        if (item.category !== undefined) {
            mapped.item_category = item.category;
        }
        if (item.variant !== undefined) {
            mapped.item_variant = item.variant;
        }
        if (item.index !== undefined) {
            mapped.index = item.index;
        }
        if (item.discount !== undefined) {
            mapped.discount = item.discount;
        }
        if (listContext?.listId !== undefined) {
            mapped.item_list_id = listContext.listId;
        }
        if (listContext?.listName !== undefined) {
            mapped.item_list_name = listContext.listName;
        }
        return mapped;
    });
}

export function forwardEventToGa4(gtag: Gtag, envelope: AnalyticsEnvelope): void {
    switch (envelope.event) {
        case "analytics:view_item_list": {
            const { currency, listId, listName, items } = envelope.payload;
            gtag("event", "view_item_list", {
                currency,
                ...(listId !== undefined ? { item_list_id: listId } : {}),
                ...(listName !== undefined ? { item_list_name: listName } : {}),
                items: mapGa4Items(items, { listId, listName }),
            });
            return;
        }
        case "analytics:select_item": {
            const { currency, listId, listName, item } = envelope.payload;
            gtag("event", "select_item", {
                currency,
                ...(listId !== undefined ? { item_list_id: listId } : {}),
                ...(listName !== undefined ? { item_list_name: listName } : {}),
                items: mapGa4Items([item], { listId, listName }),
            });
            return;
        }
        case "analytics:add_to_cart": {
            const { currency, value, items } = envelope.payload;
            gtag("event", "add_to_cart", {
                currency,
                value,
                items: mapGa4Items(items),
            });
            return;
        }
        case "analytics:remove_from_cart": {
            const { currency, value, items } = envelope.payload;
            gtag("event", "remove_from_cart", {
                currency,
                value,
                items: mapGa4Items(items),
            });
            return;
        }
        case "analytics:begin_checkout": {
            const { currency, value, coupon, items } = envelope.payload;
            gtag("event", "begin_checkout", {
                currency,
                value,
                ...(coupon !== undefined ? { coupon } : {}),
                items: mapGa4Items(items),
            });
            return;
        }
        case "analytics:add_shipping_info": {
            const { currency, value, shippingTier, coupon, items } = envelope.payload;
            gtag("event", "add_shipping_info", {
                currency,
                value,
                shipping_tier: shippingTier,
                ...(coupon !== undefined ? { coupon } : {}),
                items: mapGa4Items(items),
            });
            return;
        }
        case "analytics:add_payment_info": {
            const { currency, value, paymentType, coupon, items } = envelope.payload;
            gtag("event", "add_payment_info", {
                currency,
                value,
                payment_type: paymentType,
                ...(coupon !== undefined ? { coupon } : {}),
                items: mapGa4Items(items),
            });
            return;
        }
        case "analytics:purchase": {
            const { transactionId, currency, value, tax, shipping, coupon, items } = envelope.payload;
            gtag("event", "purchase", {
                transaction_id: transactionId,
                currency,
                value,
                tax,
                shipping,
                ...(coupon !== undefined ? { coupon } : {}),
                items: mapGa4Items(items),
            });
            return;
        }
        case "analytics:view_promotion": {
            const { promotionId, promotionName, creativeName, creativeSlot, items } = envelope.payload;
            gtag("event", "view_promotion", {
                ...(promotionId !== undefined ? { promotion_id: promotionId } : {}),
                ...(promotionName !== undefined ? { promotion_name: promotionName } : {}),
                ...(creativeName !== undefined ? { creative_name: creativeName } : {}),
                ...(creativeSlot !== undefined ? { creative_slot: creativeSlot } : {}),
                ...(items !== undefined ? { items: mapGa4Items(items) } : {}),
            });
            return;
        }
        case "analytics:select_promotion": {
            const { promotionId, promotionName, creativeName, creativeSlot, items } = envelope.payload;
            gtag("event", "select_promotion", {
                ...(promotionId !== undefined ? { promotion_id: promotionId } : {}),
                ...(promotionName !== undefined ? { promotion_name: promotionName } : {}),
                ...(creativeName !== undefined ? { creative_name: creativeName } : {}),
                ...(creativeSlot !== undefined ? { creative_slot: creativeSlot } : {}),
                ...(items !== undefined ? { items: mapGa4Items(items) } : {}),
            });
            return;
        }
        case "analytics:web_vitals": {
            const { metric, value, rating, pageType, navigation, target, detail } = envelope.payload;
            gtag("event", metric, {
                value: metric === "CLS" ? Math.round(value * 1000) : value,
                metric_value: value,
                metric_rating: rating,
                page_type: pageType,
                navigation_type: navigation,
                ...(target !== undefined ? { debug_target: target } : {}),
                ...(detail !== undefined
                    ? {
                          event_type: detail.eventType,
                          input_delay: detail.inputDelay,
                          processing_time: detail.processingTime,
                          presentation_delay: detail.presentationDelay,
                      }
                    : {}),
            });
            return;
        }
    }
}

function readJsonPayload(element: Element, attributeName: string): unknown {
    const attr = element.getAttribute(attributeName);
    const raw = attr && attr.trim() !== "" ? attr : (element.textContent ?? "");
    if (raw.trim() === "") {
        return null;
    }
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function mountConsumerElement(element: Element, doc: Document, view: Window): () => void {
    const parsed = consumerPayload(readJsonPayload(element, "data-google-analytics-config"));
    if (!parsed) {
        return () => {};
    }

    const teardowns: Array<() => void> = [];
    const deferUntil = resolveDeferUntil(element);
    const consent = defaultConsent(parsed.consent);

    const measurementId = parsed.ga4?.measurementId?.trim() ?? "";
    if (measurementId !== "") {
        const candidateSrc =
            parsed.ga4?.src && parsed.ga4.src !== ""
                ? parsed.ga4.src
                : GTAG_BASE_URL + encodeURIComponent(measurementId);
        const gaSrc = permittedGoogleTagSource(candidateSrc);
        if (gaSrc !== null) {
            const cancelWait = consentGate("analytics", consent, doc).whenAllowed(() => {
                const gtag = queueOf(view);
                startQueue(gtag, view);
                gtag("config", measurementId, { anonymize_ip: true });
                const offBus = onAnalytics((envelope) => {
                    forwardEventToGa4(gtag, envelope);
                }, { replay: true });
                teardowns.push(offBus);
                whenReady(deferUntil, () => fetchLibrary(doc, gaSrc), view);
            });
            teardowns.push(cancelWait);
        }
    }

    const conversionId = parsed.ads?.conversionId?.trim() ?? "";
    const adsSrc = parsed.ads?.src ? permittedGoogleTagSource(parsed.ads.src) : null;
    if (conversionId !== "" && adsSrc !== null) {
        const conversionLabel = parsed.ads?.conversionLabel?.trim() ?? "";
        const reportedTransactions = new Set<string>();
        const cancelWait = consentGate("ads", consent, doc).whenAllowed(() => {
            const gtag = queueOf(view);
            startQueue(gtag, view);
            gtag("config", conversionId);
            if (conversionLabel !== "") {
                const sendTo = `${conversionId}/${conversionLabel}`;
                const offBus = onAnalytics((envelope) => {
                    if (envelope.event !== "analytics:purchase") {
                        return;
                    }
                    const tx = envelope.payload.transactionId;
                    if (tx !== "" && reportedTransactions.has(tx)) {
                        return;
                    }
                    if (tx !== "") {
                        reportedTransactions.add(tx);
                    }
                    gtag("event", "conversion", {
                        send_to: sendTo,
                        value: envelope.payload.value,
                        currency: envelope.payload.currency,
                        transaction_id: tx,
                    });
                }, { replay: true });
                teardowns.push(offBus);
            }
            whenReady(deferUntil, () => fetchLibrary(doc, adsSrc), view);
        });
        teardowns.push(cancelWait);
    }

    return () => {
        for (const off of teardowns) {
            off();
        }
    };
}

function mountLegacyAdsElement(element: Element, doc: Document, view: Window): () => void {
    const parsed = legacyAdsPayload(readJsonPayload(element, "data-google-legacy-ads"));
    const src = parsed ? permittedGoogleConversionSource(parsed.src) : null;
    if (!parsed || src === null) {
        return () => {};
    }

    const consent = defaultConsent(parsed.consent);
    const teardowns: Array<() => void> = [];

    const cancelWait = consentGate("ads", consent, doc).whenAllowed(() => {
        const vars: Record<string, string | number> = { ...parsed.variables };
        const offBus = onAnalytics((envelope) => {
            if (envelope.event !== "analytics:purchase") {
                return;
            }
            if (parsed.dynamicValue) {
                vars.google_conversion_value = envelope.payload.value;
            }
            if (parsed.sendCurrency && envelope.payload.currency !== "") {
                vars.google_conversion_currency = envelope.payload.currency;
            }
            Object.assign(view, vars);
        }, { replay: true });
        teardowns.push(offBus);

        Object.assign(view, vars);
        fetchLibrary(doc, src, false);
    });
    teardowns.push(cancelWait);

    return () => {
        for (const off of teardowns) {
            off();
        }
    };
}

export function startGoogleAnalytics(root: ParentNode = document, view: Window = window): () => void {
    ensureClaimed();
    const doc = (root as Document).defaultView?.document ?? document;
    const localTeardowns: Array<() => void> = [];

    root.querySelectorAll(CONSUMER_SELECTOR).forEach((element) => {
        if (mountedConsumers.has(element)) {
            return;
        }
        mountedConsumers.add(element);
        const off = mountConsumerElement(element, doc, view);
        localTeardowns.push(off);
        activeTeardowns.add(off);
    });

    root.querySelectorAll(LEGACY_ADS_SELECTOR).forEach((element) => {
        if (mountedLegacyConsumers.has(element)) {
            return;
        }
        mountedLegacyConsumers.add(element);
        const off = mountLegacyAdsElement(element, doc, view);
        localTeardowns.push(off);
        activeTeardowns.add(off);
    });

    return () => {
        for (const off of localTeardowns) {
            off();
            activeTeardowns.delete(off);
        }
    };
}

export function resetGoogleAnalyticsConsumer(): void {
    for (const off of Array.from(activeTeardowns)) {
        off();
    }
    activeTeardowns.clear();
    mountedConsumers = new WeakSet<Element>();
    mountedLegacyConsumers = new WeakSet<Element>();
    releaseClaim?.();
    releaseClaim = null;
}

if (typeof document !== "undefined") {
    startGoogleAnalytics();
}
