// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import {
    browserEnvironment,
    startVitals,
    type VitalsEnvironment,
    type VitalsReport,
} from "mage-obsidian/runtime/vitals.ts";
import { int, shape, text } from "MageObsidian_ModernFrontend::js/payload";
import { emitAnalytics, type AnalyticsPageType } from "MageObsidian_Storefront::js/analytics-events";
import { consentFields, consentGate } from "MageObsidian_Storefront::js/consent";

const CONFIG_SELECTOR = 'script[type="application/json"][data-vitals-config]';

const configDecoder = shape({
    sampleRate: int(100),
    pageType: text("other"),
    consent: shape(consentFields),
});

export interface VitalsStartOptions {
    root?: ParentNode;
    doc?: Document;
    random?: () => number;
    environment?: VitalsEnvironment;
}

function readConfig(root: ParentNode) {
    const raw = root.querySelector(CONFIG_SELECTOR)?.textContent ?? "";
    try {
        return configDecoder(JSON.parse(raw));
    } catch {
        return null;
    }
}

export function isSampled(sampleRate: number, random: () => number = Math.random): boolean {
    if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
        return false;
    }
    return sampleRate >= 100 || random() * 100 < sampleRate;
}

export function startFieldVitals(options: VitalsStartOptions = {}): () => void {
    const doc = options.doc ?? document;
    const config = readConfig(options.root ?? doc);
    if (!config || !isSampled(config.sampleRate, options.random)) {
        return () => {};
    }

    const pageType = config.pageType as AnalyticsPageType;
    let stop: (() => void) | null = null;

    const cancelWait = consentGate("analytics", config.consent ?? undefined, doc).whenAllowed(() => {
        const vitals = startVitals(
            (report: VitalsReport) => {
                void emitAnalytics("analytics:web_vitals", { ...report, pageType });
            },
            options.environment ?? browserEnvironment(),
        );
        stop = () => vitals.stop();
    });

    return () => {
        cancelWait();
        stop?.();
        stop = null;
    };
}

if (typeof document !== "undefined") {
    startFieldVitals();
}
