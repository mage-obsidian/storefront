// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { map, shape, text, type Decoded } from "MageObsidian_ModernFrontend::js/payload";
import { consentFields, hasConsent } from "MageObsidian_Storefront::js/consent";

const scalar = (value: unknown): string | number | null =>
    typeof value === "string" || (typeof value === "number" && Number.isFinite(value)) ? value : null;

const conversionConfig = shape({ ...consentFields, src: text(""), variables: map(scalar) });

export type ConversionConfig = NonNullable<Decoded<typeof conversionConfig>>;

const SELECTOR = "[data-google-conversion]";

export function startConversion(root: ParentNode = document, view: Window = window): void {
    const doc = (root as Document).defaultView?.document ?? document;

    root.querySelectorAll<HTMLElement>(SELECTOR).forEach((element) => {
        let config: ConversionConfig | null;
        try {
            config = conversionConfig(JSON.parse(element.getAttribute("data-google-conversion") ?? ""));
        } catch {
            return;
        }
        if (config === null || !hasConsent(config, doc)) {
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
