// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { computed, watch, type ComputedRef } from "vue";
import type { AddressData } from "MageObsidian_Storefront::js/address";
import type { CarrierDestination, CheckoutItem, ShippingMethod } from "MageObsidian_Checkout::js/useCheckout";

export const PICKUP_CARRIER = "instore";
export const PICKUP_METHOD = "pickup";

export interface PickupSavedAddress {
    id: number;
    isDefaultShipping?: boolean;
}

export interface PickupCheckout {
    selectedMethod: ShippingMethod | null;
    carrierDestination: CarrierDestination | null;
    shippingAddress: AddressData;
    billingAddress?: AddressData;
    savedAddresses?: PickupSavedAddress[];
    selectedAddressId?: number | null;
    selectedBillingAddressId?: number | null;
    sameAsShipping: boolean;
    selectMethod: (method: ShippingMethod) => void;
    selectBillingAddress?: (id: number | null) => void;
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

function isBlankAddress(address: AddressData | undefined): boolean {
    if (address === undefined) {
        return true;
    }
    return (
        address.firstname.trim() === "" &&
        address.lastname.trim() === "" &&
        address.city.trim() === "" &&
        address.postcode.trim() === "" &&
        address.street.every((line) => line.trim() === "")
    );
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
    let autoSelectedBillingId: number | null = null;

    function seedBilling(): void {
        if (previousSameAsShipping !== true) {
            return;
        }
        if ((checkout.selectedBillingAddressId ?? null) !== null || !isBlankAddress(checkout.billingAddress)) {
            return;
        }
        const saved = checkout.savedAddresses ?? [];
        if (saved.length > 0 && checkout.selectBillingAddress !== undefined) {
            const preferred =
                saved.find((entry) => entry.id === checkout.selectedAddressId) ??
                saved.find((entry) => entry.isDefaultShipping) ??
                saved[0];
            if (preferred !== undefined) {
                checkout.selectBillingAddress(preferred.id);
                autoSelectedBillingId = preferred.id;
                return;
            }
        }
        const source = personalAddress ?? checkout.shippingAddress;
        if (checkout.billingAddress !== undefined && !isBlankAddress(source)) {
            checkout.billingAddress = copyOf(source);
        }
    }

    watch(
        selected,
        (active) => {
            if (active) {
                if (previousSameAsShipping === null) {
                    previousSameAsShipping = checkout.sameAsShipping;
                    checkout.sameAsShipping = false;
                }
                seedBilling();
                return;
            }
            if (previousSameAsShipping !== null) {
                checkout.sameAsShipping = previousSameAsShipping;
                previousSameAsShipping = null;
            }
            if (autoSelectedBillingId !== null && checkout.selectedBillingAddressId === autoSelectedBillingId) {
                checkout.selectBillingAddress?.(null);
            }
            autoSelectedBillingId = null;
        },
        { immediate: true },
    );

    watch(
        () => checkout.savedAddresses?.length ?? 0,
        () => {
            if (selected.value) {
                seedBilling();
            }
        },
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
