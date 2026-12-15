// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
/**
 * Google Analytics 4, over the platform's own configuration and the platform's
 * own consent rule.
 *
 * The data comes from Magento's Ga block unchanged — measurement id, cookie
 * restriction, and on the success page the order it just placed. What this adds
 * is the deferral: gtag is a third-party script and is held until the shopper
 * interacts, except where the page declares otherwise. The success page is the
 * one that declares otherwise, because a purchase that waits for an interaction
 * is a purchase that is never reported.
 */
import { bool, list, num, shape, text, type Decoded } from "MageObsidian_ModernFrontend::js/payload";
import { isGoogleAnalyticsConsumerClaimed } from "MageObsidian_Storefront::js/analytics-events";
import { consentFields, hasConsent } from "MageObsidian_Storefront::js/consent";
import { whenReady, type DeferUntil } from "MageObsidian_Storefront::js/deferred-scripts";

export const LEGACY_ANALYTICS_SHIM_DEPRECATED = {
    since: "4.5.0",
    removeIn: "5.0.0",
    replacement: "mage-obsidian/module-google-analytics",
} as const;

const orderTracking = shape({
    transaction_id: text(""),
    value: num(0),
    tax: num(0),
    shipping: num(0),
    currency: text(""),
});

const analyticsConfig = shape({
    ...consentFields,
    pageTrackingData: shape({ measurementId: text(""), optPageUrl: text(undefined) }),
    ordersTrackingData: shape({ orders: list(orderTracking), products: list(shape({})) }),
    googleAnalyticsAvailable: bool(false),
});

const adsConversion = shape({
    sendTo: text(""),
    value: num(0),
    currency: text(""),
    transactionId: text(""),
});

const adsConfig = shape({
    ...consentFields,
    conversionId: text(""),
    src: text(""),
    conversion: adsConversion,
});

export type OrderTracking = NonNullable<Decoded<typeof orderTracking>>;

export type AnalyticsConfig = NonNullable<Decoded<typeof analyticsConfig>>;

export type AdsConversion = NonNullable<Decoded<typeof adsConversion>>;

export type AdsConfig = NonNullable<Decoded<typeof adsConfig>>;

type Gtag = (...args: unknown[]) => void;
type Holder = Window & { dataLayer?: unknown[]; gtag?: Gtag };

const SELECTOR = "[data-analytics]";
const ADS_SELECTOR = "[data-google-ads]";
const CONSUMER_MARKER_SELECTOR = "[data-google-analytics-consumer]";
const LIBRARY = "https://www.googletagmanager.com/gtag/js?id=";

export const ALLOWED_GOOGLE_ADS_HOSTS: ReadonlySet<string> = new Set([
    "www.googletagmanager.com",
    "www.googleadservices.com",
    "googleads.g.doubleclick.net",
]);

export function permittedGoogleAdsSource(src: string): string | null {
    try {
        const url = new URL(src);
        if (url.protocol !== "https:" || url.username !== "" || url.password !== "") {
            return null;
        }
        return ALLOWED_GOOGLE_ADS_HOSTS.has(url.host) ? url.href : null;
    } catch {
        return null;
    }
}

export function mayReport(config: AnalyticsConfig, doc: Document = document): boolean {
    if (!config.googleAnalyticsAvailable || !config.pageTrackingData?.measurementId) {
        return false;
    }
    return hasConsent(config, doc);
}

export function mayAdvertise(config: AdsConfig, doc: Document = document): boolean {
    return Boolean(config.conversionId) && hasConsent(config, doc);
}

function queueOf(view: Window): Gtag {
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
    const started = ((view as Holder).dataLayer ?? []).some((entry) => (entry as ArrayLike<unknown>)[0] === "js");
    if (!started) {
        gtag("js", new Date());
    }
}

function fetchLibrary(doc: Document, src: string): void {
    if (Array.from(doc.querySelectorAll("script")).some((script) => script.getAttribute("src") === src)) {
        return;
    }
    const script = doc.createElement("script");
    script.async = true;
    script.src = src;
    doc.head.appendChild(script);
}

export function advertise(config: AdsConfig, view: Window = window): void {
    const gtag = queueOf(view);
    startQueue(gtag, view);
    gtag("config", config.conversionId);

    if (config.conversion) {
        gtag("event", "conversion", {
            send_to: config.conversion.sendTo,
            value: config.conversion.value,
            currency: config.conversion.currency,
            transaction_id: config.conversion.transactionId,
        });
    }
}

export function report(config: AnalyticsConfig, view: Window = window): void {
    const gtag = queueOf(view);
    startQueue(gtag, view);
    gtag("config", config.pageTrackingData?.measurementId ?? "", { anonymize_ip: true });

    const order = config.ordersTrackingData?.orders?.[0];
    if (order) {
        gtag("event", "purchase", { ...order, items: config.ordersTrackingData?.products ?? [] });
    }
}

export function isSuppressedByGoogleAnalyticsConsumer(
    root: ParentNode = document,
    doc: Document = document,
): boolean {
    if (isGoogleAnalyticsConsumerClaimed()) {
        return true;
    }
    if (typeof root.querySelector === "function" && root.querySelector(CONSUMER_MARKER_SELECTOR) !== null) {
        return true;
    }
    return typeof doc.querySelector === "function" && doc.querySelector(CONSUMER_MARKER_SELECTOR) !== null;
}

export function startAnalytics(root: ParentNode = document, view: Window = window): void {
    const doc = (root as Document).defaultView?.document ?? document;
    if (isSuppressedByGoogleAnalyticsConsumer(root, doc)) {
        return;
    }

    root.querySelectorAll<HTMLElement>(SELECTOR).forEach((element) => {
        let config: AnalyticsConfig | null;
        try {
            config = analyticsConfig(JSON.parse(element.getAttribute("data-analytics") ?? ""));
        } catch {
            return;
        }
        if (config === null || !mayReport(config, doc)) {
            return;
        }

        // The queue is filled first and the library is fetched on the deferral
        // mechanism's schedule: what is queued before it lands is drained the
        // moment it does, so nothing is lost between the shopper's first move
        // and the script arriving.
        report(config, view);

        const until = (element.getAttribute("data-until") as DeferUntil | null) ?? "interaction";
        whenReady(
            until,
            () => fetchLibrary(doc, LIBRARY + encodeURIComponent(config.pageTrackingData?.measurementId ?? "")),
            view,
        );
    });

    root.querySelectorAll<HTMLElement>(ADS_SELECTOR).forEach((element) => {
        let config: AdsConfig | null;
        try {
            config = adsConfig(JSON.parse(element.getAttribute("data-google-ads") ?? ""));
        } catch {
            return;
        }
        const adsSrc = config ? permittedGoogleAdsSource(config.src) : null;
        if (config === null || adsSrc === null || !mayAdvertise(config, doc)) {
            return;
        }

        advertise(config, view);

        const until = (element.getAttribute("data-until") as DeferUntil | null) ?? "interaction";
        whenReady(until, () => fetchLibrary(doc, adsSrc), view);
    });
}

startAnalytics();
