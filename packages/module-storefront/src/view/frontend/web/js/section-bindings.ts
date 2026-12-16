// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { customerSections } from "MageObsidian_ModernFrontend::js/customer-sections";
import type { SectionDataApi } from "MageObsidian_ModernFrontend::js/customer-sections";
import { useActivity } from "MageObsidian_ModernFrontend::js/activity";
import type { ActivityApi } from "MageObsidian_ModernFrontend::js/activity";
import { int, text } from "MageObsidian_ModernFrontend::js/payload";
import { digitNudge } from "MageObsidian_Storefront::js/digitNudge";

export const COUNT_ATTRIBUTE = "data-section-count";
export const TEXT_ATTRIBUTE = "data-section-text";
export const LABEL_ATTRIBUTE = "data-section-label";
export const PRICE_ATTRIBUTE = "data-section-price";
export const TEMPLATE_ATTRIBUTE = "data-section-template";
export const BUSY_ATTRIBUTE = "data-section-busy";
export const COUNT_TOKEN = "{count}";
export const BUSY_CLASS = "is-syncing";

const decodeCount = int<null>(null);
const decodeText = text<null>(null);

export interface SectionPath {
    section: string;
    path: string[];
}

type SectionRecord = Record<string, unknown> | null | undefined;

export function parseBinding(value: string | null): SectionPath | null {
    const [section, path] = String(value ?? "").split(":");
    if (!section || !path) {
        return null;
    }

    return { section, path: path.split(".").filter(Boolean) };
}

export function resolveValue(section: SectionRecord, path: string[]): unknown {
    let current: unknown = section;
    for (const key of path) {
        if (typeof current !== "object" || current === null) {
            return undefined;
        }
        current = (current as Record<string, unknown>)[key];
    }

    return current;
}

export function readCount(value: unknown): number | null {
    if (Array.isArray(value)) {
        return value.length;
    }
    if (typeof value === "object" && value !== null) {
        return Object.keys(value).length;
    }
    const count = decodeCount(value);

    return count !== null && count >= 0 ? count : null;
}

export function readText(value: unknown): string | null {
    const decoded = decodeText(value);

    return decoded === null || decoded === "" ? null : decoded;
}

export function readPrice(value: unknown): string | null {
    const markup = decodeText(value);
    if (markup === null || markup === "") {
        return null;
    }
    const body = new DOMParser().parseFromString(markup, "text/html").body;
    const amount = (body.querySelector(".price")?.textContent ?? body.textContent ?? "").replace(/\s+/g, " ").trim();

    return amount === "" ? null : amount;
}

export function renderLabel(template: string, count: number): string {
    return template.split(COUNT_TOKEN).join(String(count));
}

interface Binding {
    element: HTMLElement;
    target: SectionPath;
    apply(value: unknown): void;
}

function countBinding(element: HTMLElement, target: SectionPath): Binding {
    return {
        element,
        target,
        apply(value) {
            const count = readCount(value);
            if (count === null) {
                return;
            }
            element.textContent = count > 0 ? String(count) : "";
            element.hidden = count === 0;
            element.style.setProperty("translate", digitNudge(count));
        },
    };
}

function textBinding(element: HTMLElement, target: SectionPath): Binding {
    return {
        element,
        target,
        apply(value) {
            const next = readText(value);
            if (next !== null && element.textContent !== next) {
                element.textContent = next;
            }
        },
    };
}

function priceBinding(element: HTMLElement, target: SectionPath): Binding {
    return {
        element,
        target,
        apply(value) {
            const next = readPrice(value);
            if (next !== null && element.textContent !== next) {
                element.textContent = next;
            }
        },
    };
}

function labelBinding(element: HTMLElement, target: SectionPath): Binding {
    let written = false;

    return {
        element,
        target,
        apply(value) {
            const count = readCount(value);
            const template = element.getAttribute(TEMPLATE_ATTRIBUTE);
            if (count === null || template === null) {
                return;
            }
            const next = renderLabel(template, count);
            if (element.textContent === next) {
                return;
            }
            element.textContent = next;
            if (!written) {
                written = true;
                element.setAttribute("aria-live", "polite");
            }
        },
    };
}

function collect(root: ParentNode): Binding[] {
    const bindings: Binding[] = [];
    const kinds: Array<[string, (element: HTMLElement, target: SectionPath) => Binding]> = [
        [COUNT_ATTRIBUTE, countBinding],
        [TEXT_ATTRIBUTE, textBinding],
        [PRICE_ATTRIBUTE, priceBinding],
        [LABEL_ATTRIBUTE, labelBinding],
    ];
    for (const [attribute, create] of kinds) {
        for (const element of root.querySelectorAll<HTMLElement>(`[${attribute}]`)) {
            const target = parseBinding(element.getAttribute(attribute));
            if (target) {
                bindings.push(create(element, target));
            }
        }
    }

    return bindings;
}

function bindBusy(root: ParentNode, activity: ActivityApi): () => void {
    const elements = Array.from(root.querySelectorAll<HTMLElement>(`[${BUSY_ATTRIBUTE}]`));
    if (elements.length === 0) {
        return () => undefined;
    }
    const paint = (scope: string, pending: number): void => {
        for (const element of elements) {
            if (element.getAttribute(BUSY_ATTRIBUTE) === scope) {
                element.classList.toggle(BUSY_CLASS, pending > 0);
            }
        }
    };
    for (const scope of new Set(
        elements.map((element) => element.getAttribute(BUSY_ATTRIBUTE) ?? ""),
    )) {
        paint(scope, activity.pending(scope));
    }

    return activity.subscribe(paint);
}

export function bindSectionElements(
    root: ParentNode,
    sections: SectionDataApi,
    activity: ActivityApi,
): () => void {
    const bindings = collect(root);
    const names = Array.from(new Set(bindings.map((binding) => binding.target.section)));
    const stopSections =
        names.length === 0
            ? () => undefined
            : sections.watchSections(names, (selection) => {
                  for (const binding of bindings) {
                      const section = selection[binding.target.section] as SectionRecord;
                      if (section === null || section === undefined) {
                          continue;
                      }
                      binding.apply(resolveValue(section, binding.target.path));
                  }
              });
    const stopBusy = bindBusy(root, activity);

    return () => {
        stopSections();
        stopBusy();
    };
}

if (typeof document !== "undefined") {
    bindSectionElements(document, customerSections(), useActivity());
}
