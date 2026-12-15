// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
/**
 * The opt-in a customer gives — or takes back — for an administrator to browse
 * inside their session.
 *
 * The platform reads a value, not a checkbox: an unchecked checkbox posts
 * nothing at all, so a customer who turned assistance off would post an empty
 * form field and Magento would read no decision from it. The hidden field
 * carries the decision either way, which is what makes "off" mean off.
 */
const FIELD = "[data-assistance-decision]";
const CHECKBOX = "[data-assistance-checkbox]";

const bound = new WeakSet<EventTarget>();

export function decisionFor(checked: boolean, field: HTMLElement): string | null {
    const value = checked ? field.dataset.assistanceAllowedValue : field.dataset.assistanceDeniedValue;
    const trimmed = value?.trim() ?? "";

    return trimmed === "" ? null : trimmed;
}

export function recordDecision(form: ParentNode): string | null {
    const checkbox = form.querySelector<HTMLInputElement>(CHECKBOX);
    const field = form.querySelector<HTMLInputElement>(FIELD);
    if (!checkbox || !field) {
        return null;
    }

    const decision = decisionFor(checkbox.checked, field);
    if (decision === null) {
        return null;
    }

    field.value = decision;
    return decision;
}

export function bindShoppingAssistance(root: ParentNode & EventTarget = document): void {
    if (bound.has(root)) {
        return;
    }
    bound.add(root);

    root.querySelectorAll<HTMLElement>(CHECKBOX).forEach((checkbox) => {
        const form = checkbox.closest("form");
        if (form) {
            recordDecision(form);
        }
    });

    root.addEventListener("change", (event) => {
        const target = event.target;
        if (target instanceof HTMLInputElement && target.matches(CHECKBOX)) {
            const form = target.closest("form");
            if (form) {
                recordDecision(form);
            }
        }
    });

    root.addEventListener(
        "submit",
        (event) => {
            const form = event.target;
            if (form instanceof HTMLFormElement) {
                recordDecision(form);
            }
        },
        true,
    );
}

bindShoppingAssistance();
