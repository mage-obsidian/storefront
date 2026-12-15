// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { computed, watch, type ComputedRef } from "vue";
import type { AddressData } from "MageObsidian_Storefront::js/address";
import type { CarrierDestination, CheckoutItem, ShippingMethod } from "MageObsidian_Checkout::js/useCheckout";

export const PICKUP_CARRIER = "instore";
export const PICKUP_METHOD = "pickup";

export interface PickupCheckout {
    selectedMethod: ShippingMethod | null;
    carrierDestination: CarrierDestination | null;
    shippingAddress: AddressData;
    sameAsShipping: boolean;
    selectMethod: (method: ShippingMethod) => void;
    setCarrierDestination: (destination: CarrierDestination | null) => void;
}

export interface PickupCarrier {
    selected: ComputedRef<boolean>;
    ready: ComputedRef<boolean>;
}

export function pickupMethodFor(code: string = PICKUP_CARRIER): ShippingMethod {
    return {
        carrier_code: code,
        method_code: PICKUP_METHOD,
        carrier_title: "",
        method_title: "",
        amount: 0,
        available: true,
    };
}

export function cartKeyOf(items: Array<Pick<CheckoutItem, "id">>): string {
    return items
        .map((item) => String(item.id))
        .filter((id) => id !== "")
        .sort()
        .join(",");
}

export function leaveSelection(checkout: PickupCheckout, fallback: ShippingMethod | undefined): void {
    if (fallback !== undefined) {
        checkout.selectMethod(fallback);
        return;
    }
    checkout.selectedMethod = null;
    checkout.setCarrierDestination(null);
}

function copyOf(address: AddressData): AddressData {
    return { ...address, street: [...address.street] };
}

export function usePickupCarrier(checkout: PickupCheckout): PickupCarrier {
    const selected = computed(() => checkout.selectedMethod?.carrier_code === PICKUP_CARRIER);
    const destination = computed(() =>
        selected.value && checkout.carrierDestination?.carrierCode === PICKUP_CARRIER
            ? checkout.carrierDestination
            : null,
    );
    const ready = computed(() => destination.value !== null);

    let previousSameAsShipping: boolean | null = null;
    let personalAddress: AddressData | null = null;

    watch(
        selected,
        (active) => {
            if (active) {
                if (previousSameAsShipping === null) {
                    previousSameAsShipping = checkout.sameAsShipping;
                    checkout.sameAsShipping = false;
                }
                return;
            }
            if (previousSameAsShipping !== null) {
                checkout.sameAsShipping = previousSameAsShipping;
                previousSameAsShipping = null;
            }
        },
        { immediate: true },
    );

    watch(
        () => destination.value?.address ?? null,
        (address) => {
            if (address !== null) {
                if (personalAddress === null) {
                    personalAddress = copyOf(checkout.shippingAddress);
                }
                checkout.shippingAddress = copyOf(address);
                return;
            }
            if (personalAddress !== null) {
                checkout.shippingAddress = personalAddress;
                personalAddress = null;
            }
        },
        { immediate: true },
    );

    return { selected, ready };
}
