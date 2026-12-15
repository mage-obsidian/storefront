// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
export const BUY_FORM_SELECTOR = 'form[data-buy-form]';

export function findBuyForm(
    productId?: number | string | null,
    root: ParentNode = document,
): HTMLFormElement | null {
    if (productId === undefined || productId === null || productId === '') {
        return root.querySelector<HTMLFormElement>(BUY_FORM_SELECTOR);
    }
    const id = String(productId);
    for (const form of root.querySelectorAll<HTMLFormElement>(BUY_FORM_SELECTOR)) {
        if (form.dataset.productId === id) {
            return form;
        }
    }
    return null;
}

export function buyFormData(
    productId?: number | string | null,
    root: ParentNode = document,
): FormData | null {
    const form = findBuyForm(productId, root);
    return form ? new FormData(form) : null;
}

export function withBuyFormData(
    target: FormData,
    productId?: number | string | null,
    root: ParentNode = document,
): FormData {
    const source = buyFormData(productId, root);
    if (source === null) {
        return target;
    }
    for (const [key, value] of source.entries()) {
        if (key.endsWith('[]') || !target.has(key)) {
            target.append(key, value);
        }
    }
    return target;
}
