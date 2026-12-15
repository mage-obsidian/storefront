// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { map, shape, text, type Decoded } from "MageObsidian_ModernFrontend::js/payload";
import { isGoogleAnalyticsConsumerClaimed } from "MageObsidian_Storefront::js/analytics-events";
import { consentFields, hasConsent } from "MageObsidian_Storefront::js/consent";

export const LEGACY_GOOGLE_CONVERSION_SHIM_DEPRECATED = {
    since: "4.5.0",
    removeIn: "5.0.0",
    replacement: "mage-obsidian/module-google-analytics",
} as const;

const scalar = (value: unknown): string | number | null =>
    typeof value === "string" || (typeof value === "number" && Number.isFinite(value)) ? value : null;

const conversionConfig = shape({ ...consentFields, src: text(""), variables: map(scalar) });

export type ConversionConfig = NonNullable<Decoded<typeof conversionConfig>>;

const SELECTOR = "[data-google-conversion]";

export const CONVERSION_HOST = "www.googleadservices.com";

export function isGoogleConversionSource(src: string): boolean {
    try {
        const url = new URL(src);
        return url.protocol === "https:" && url.host === CONVERSION_HOST;
    } catch {
        return false;
    }
}

export function startConversion(root: ParentNode = document, view: Window = window): void {
    const doc = (root as Document).defaultView?.document ?? document;
    if (
        isGoogleAnalyticsConsumerClaimed() ||
        root.querySelector?.("[data-google-analytics-consumer], [data-google-legacy-ads]") !== null ||
        doc.querySelector?.("[data-google-analytics-consumer], [data-google-legacy-ads]") !== null
    ) {
        return;
    }

    root.querySelectorAll<HTMLElement>(SELECTOR).forEach((element) => {
        let config: ConversionConfig | null;
        try {
            config = conversionConfig(JSON.parse(element.getAttribute("data-google-conversion") ?? ""));
        } catch {
            return;
        }
        if (config === null || !isGoogleConversionSource(config.src) || !hasConsent(config, doc)) {
            return;
        }
        if (Array.from(doc.querySelectorAll("script")).some((script) => script.getAttribute("src") === config.src)) {
            return;
        }

        Object.assign(view, config.variables);
        const script = doc.createElement("script");
        script.src = config.src;
        doc.head.appendChild(script);
    });
}

startConversion();
