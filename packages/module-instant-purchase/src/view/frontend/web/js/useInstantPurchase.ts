// This file is part of the MageObsidian - InstantPurchase project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
/**
 * `useInstantPurchase` — Vue-free logic for the PDP instant-purchase button.
 *
 * It reads the native `instant-purchase` customer-data section (token + default
 * addresses + shipping method, populated only when a tokenizing gateway is
 * configured) and, on confirm, POSTs the native place-order controller with those
 * instant-purchase params plus the product-form fields. The product fields are
 * serialized from the PDP simple form (`form.pdp__form`), so simple/simple-with-
 * options work; configurable/bundle (island-only, no plain form) submit without
 * their selected options and are left unverified — there is no tokenizing gateway
 * in this environment to exercise the charge path.
 */
import { computed, type ComputedRef } from 'vue';
import { useCustomerData } from 'MageObsidian_ModernFrontend::js/customer-data';
import { bool, shape, text, type Decoded } from 'MageObsidian_ModernFrontend::js/payload';

const address = shape({ id: text(''), summary: text('') });

const instantPurchaseSection = shape({
    available: bool(false),
    paymentToken: shape({ publicHash: text(''), summary: text('') }),
    shippingAddress: address,
    billingAddress: address,
    shippingMethod: shape({ carrier: text(''), method: text(''), summary: text('') }),
});

const placeOrderResponse = shape({ response: text('') });

export type InstantPurchaseSection = NonNullable<Decoded<typeof instantPurchaseSection>>;

const UNAVAILABLE: InstantPurchaseSection = {
    available: false,
    paymentToken: null,
    shippingAddress: null,
    billingAddress: null,
    shippingMethod: null,
};

export interface PlaceOrderResult {
    ok: boolean;
    message: string;
}

interface SectionStore {
    section(name: string): unknown;
    reload(names?: string[], options?: { force?: boolean }): Promise<void>;
}

export interface InstantPurchaseController {
    data: ComputedRef<InstantPurchaseSection>;
    available: ComputedRef<boolean>;
    placeOrder(): Promise<PlaceOrderResult>;
}

export function createInstantPurchase(
    purchaseUrl: string,
    doc: Document = document,
    store: SectionStore = useCustomerData() as unknown as SectionStore,
): InstantPurchaseController {
    const data = computed<InstantPurchaseSection>(
        () => instantPurchaseSection(store.section('instant-purchase')) ?? UNAVAILABLE,
    );
    const available = computed(() => data.value.available);

    function buildBody(): FormData {
        const body = new FormData();
        const form = doc.querySelector<HTMLFormElement>('[data-pdp] form.pdp__form');
        if (form) {
            for (const [key, value] of new FormData(form).entries()) {
                body.append(key, value);
            }
        }
        const d = data.value;
        body.set('instant_purchase_payment_token', d.paymentToken?.publicHash ?? '');
        body.set('instant_purchase_shipping_address', d.shippingAddress?.id ?? '');
        body.set('instant_purchase_billing_address', d.billingAddress?.id ?? '');
        body.set('instant_purchase_carrier', d.shippingMethod?.carrier ?? '');
        body.set('instant_purchase_shipping', d.shippingMethod?.method ?? '');
        return body;
    }

    async function placeOrder(): Promise<PlaceOrderResult> {
        const response = await fetch(purchaseUrl, {
            method: 'POST',
            headers: { 'X-Requested-With': 'XMLHttpRequest' },
            body: buildBody(),
            credentials: 'same-origin',
        });
        let message = '';
        try {
            message = placeOrderResponse(await response.json())?.response ?? '';
        } catch {
            // Non-JSON response; keep the HTTP status as the only signal.
        }
        const ok = response.ok;
        if (ok) {
            try {
                await store.reload([], { force: true });
            } catch {
                // Section refresh is non-fatal; the next navigation reconciles.
            }
        }
        return { ok, message };
    }

    return { data, available, placeOrder };
}
