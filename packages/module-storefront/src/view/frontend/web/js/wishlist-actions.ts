// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
/**
 * Delegated heart toggle for the product cards / PDP. Each ships a real
 * `<form data-add-to-wishlist>` that POSTs to wishlist/index/add and works with
 * no JS. One listener per page reflects membership on every heart (filled +
 * aria-pressed) reactively from the customer-data wishlist section, and toggles
 * add/remove via AJAX. Guests fall through to the native POST (redirect to login).
 */
import events from 'MageObsidian_ModernFrontend::js/events';
import { MutationPhase } from 'mage-obsidian/runtime/mutationEvent.ts';
import { listingEvent } from 'MageObsidian_Storefront::js/listing-events';
import { requireCookies } from 'mage-obsidian/runtime/cookies.ts';
import { customerSections } from 'MageObsidian_ModernFrontend::js/customer-sections';
import { useWishlist } from 'MageObsidian_Storefront::js/useWishlist';
import { ensureFormKey } from 'MageObsidian_Storefront::js/form-key-provider';
import { i18n } from 'mage-obsidian/runtime/i18nCore.ts';
import { notify, NotificationTone } from 'MageObsidian_Storefront::js/notifications';

function init(): void {
    ensureFormKey();
    const wishlist = useWishlist();

    const reflect = (): void => {
        const saved = wishlist.saved.value;
        document.querySelectorAll<HTMLElement>('[data-add-to-wishlist]').forEach((form) => {
            const inList = String(form.dataset.productId ?? '') in saved;
            form.classList.toggle('is-saved', inList);
            form.querySelector('button')?.setAttribute('aria-pressed', inList ? 'true' : 'false');
        });
    };

    customerSections().watchSections(['wishlist'], reflect);
    events.observe(listingEvent(MutationPhase.After), reflect);

    document.addEventListener('submit', async (event) => {
        const form = (event.target as HTMLElement | null)?.closest?.<HTMLFormElement>('form[data-add-to-wishlist]');
        if (!form) {
            return;
        }
        if (!requireCookies()) {
            event.preventDefault();
            return;
        }
        if (!wishlist.isLoggedIn.value) {
            return;
        }
        event.preventDefault();

        const id = form.dataset.productId ?? '';
        const button = form.querySelector<HTMLButtonElement>('button');
        const removing = wishlist.has(id);
        button?.setAttribute('aria-busy', 'true');

        const ok = removing ? await wishlist.remove(id) : await wishlist.add(form);
        void notify(
            ok
                ? (removing ? i18n.$t('Removed from wish list') : i18n.$t('Added to wish list'))
                : i18n.$t('Could not update wish list'),
            ok ? NotificationTone.Success : NotificationTone.Error,
        );
        button?.removeAttribute('aria-busy');
    });
}

init();
