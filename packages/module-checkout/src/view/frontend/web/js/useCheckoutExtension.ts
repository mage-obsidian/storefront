// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { computed, reactive, readonly } from 'vue';
import { useCheckout, type PlaceOrderOptions } from 'MageObsidian_Checkout::js/useCheckout';
import { useCustomerData } from 'MageObsidian_ModernFrontend::js/customer-data';

const PRIVATE_SECTION = 'obsidian-checkout';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

export function useCheckoutExtension(slot: string) {
    const checkout = useCheckout();
    const customerData = useCustomerData();

    const state = readonly(
        reactive({
            step: computed(() => checkout.step),
            email: computed(() => checkout.email),
            isLoggedIn: computed(() => checkout.isLoggedIn),
            items: computed(() => checkout.items),
            grandTotal: computed(() => checkout.grandTotal),
            totals: computed(() => checkout.quoteTotals),
            totalSegments: computed(() => checkout.totalSegments),
            shippingAddress: computed(() => checkout.shippingAddress),
            selectedShippingMethod: computed(() => checkout.selectedMethod),
            paymentMethods: computed(() => checkout.offeredMethods),
            selectedPayment: computed(() => checkout.selectedPayment),
            takesOver: computed(() => checkout.selectedMethodTakesOver),
            placingOrder: computed(() => checkout.placingOrder),
            orderError: computed(() => checkout.orderError),
        }),
    );

    const privateConfig = computed<Readonly<Record<string, unknown>>>(() => {
        const section = customerData.section(PRIVATE_SECTION);
        const extensions = isRecord(section) && isRecord(section.extensions) ? section.extensions : {};
        const own = extensions[slot] ?? checkout.extensionConfig[slot];

        return readonly(isRecord(own) ? { ...own } : {});
    });

    return {
        slot,
        state,
        privateConfig,
        runQuoteMutation: <T>(task: () => Promise<T>): Promise<T> => checkout.runQuoteMutation(task, { refresh: true }),
        savePaymentInformation: (): Promise<boolean> => checkout.savePaymentInformation(),
        placeOrder: (options: PlaceOrderOptions = {}): Promise<number | null> => checkout.placeOrder(options),
    };
}

export default useCheckoutExtension;
