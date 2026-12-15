// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
/**
 * Progressive enhancement for add-to-cart. The product card ships a real
 * `<form data-add-to-cart>` that POSTs to checkout/cart/add and works with no
 * JS. This single delegated listener (one per page, not one app per card)
 * intercepts those submits, adds via `useCart` (AJAX, no reload), and announces
 * the result through a toast event. The reactive cart count updates on its own.
 */
import { useCart } from 'MageObsidian_Storefront::js/useCart';
import { ensureFormKey } from 'MageObsidian_Storefront::js/form-key-provider';
import { i18n } from 'mage-obsidian/runtime/i18nCore.ts';
import { notify, NotificationTone } from 'MageObsidian_Storefront::js/notifications';
import { setButtonBusy } from 'MageObsidian_Storefront::js/button-state';

const CART_ADD_PATH = /(?:^|\/)checkout\/cart\/add(?:\/|$)/;

export function isCartAddForm(form: HTMLFormElement): boolean {
    let target: URL;
    try {
        target = new URL(form.getAttribute('action') ?? '', document.baseURI);
    } catch {
        return false;
    }
    if (target.origin !== window.location.origin) {
        return false;
    }
    return CART_ADD_PATH.test(target.pathname.replace(/\/{2,}/g, '/'));
}

function init(): void {
    // FPC-safe form key: the baked key may be stale on cached HTML.
    ensureFormKey();
    const cart = useCart();

    document.addEventListener('submit', async (event) => {
        const form = (event.target as HTMLElement | null)?.closest?.<HTMLFormElement>('form[data-add-to-cart]');
        if (!form || !isCartAddForm(form)) {
            return;
        }
        event.preventDefault();

        const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
        setButtonBusy(button, true);

        const { ok, message, announced } = await cart.addFromForm(form);
        if (!announced) {
            void notify(
                message ?? (ok ? i18n.$t('Added to cart') : i18n.$t('Could not add to cart')),
                ok ? NotificationTone.Success : NotificationTone.Error,
            );
        }

        setButtonBusy(button, false);
    });
}

init();
