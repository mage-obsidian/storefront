// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
/**
 * Delegated add-to-compare toggle for the product cards / PDP. Each ships a real
 * `<form data-add-to-compare>` that POSTs to catalog/product_compare/add and
 * works with no JS. One listener per page reflects membership (aria-pressed +
 * is-compared) reactively from the customer-data section and toggles via AJAX.
 */
import events from 'MageObsidian_ModernFrontend::js/events';
import { MutationPhase } from 'mage-obsidian/runtime/mutationEvent.ts';
import { listingEvent } from 'MageObsidian_Storefront::js/listing-events';
import { customerSections } from 'MageObsidian_ModernFrontend::js/customer-sections';
import { useCompare } from 'MageObsidian_Storefront::js/useCompare';
import { ensureFormKey } from 'MageObsidian_Storefront::js/form-key-provider';
import { i18n } from 'mage-obsidian/runtime/i18nCore.ts';
import { notify, NotificationTone } from 'MageObsidian_Storefront::js/notifications';

function init(): void {
    ensureFormKey();
    const compare = useCompare();

    const reflect = (): void => {
        const ids = new Set(compare.items.value.map((item) => String(item.id)));
        document.querySelectorAll<HTMLElement>('[data-add-to-compare]').forEach((form) => {
            const inList = ids.has(String(form.dataset.productId ?? ''));
            form.classList.toggle('is-compared', inList);
            form.querySelector('button')?.setAttribute('aria-pressed', inList ? 'true' : 'false');
        });
    };

    customerSections().watchSections(['compare-products'], reflect);
    events.observe(listingEvent(MutationPhase.After), reflect);

    document.addEventListener('submit', async (event) => {
        const form = (event.target as HTMLElement | null)?.closest?.<HTMLFormElement>('form[data-add-to-compare]');
        if (!form) {
            return;
        }
        event.preventDefault();

        const id = form.dataset.productId ?? '';
        const button = form.querySelector<HTMLButtonElement>('button');
        const removing = compare.has(id);
        button?.setAttribute('aria-busy', 'true');

        const ok = removing ? await compare.remove(id) : await compare.add(form);
        void notify(
            ok
                ? (removing ? i18n.$t('Removed from compare') : i18n.$t('Added to compare'))
                : i18n.$t('Could not update compare'),
            ok ? NotificationTone.Success : NotificationTone.Error,
        );
        button?.removeAttribute('aria-busy');
    });
}

init();
