<!--
 This file is part of the MageObsidian - Checkout project.

 SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { computed, ref } from "vue";
import { useCheckout, type ShippingMethod } from "MageObsidian_Checkout::js/useCheckout";
import { basisLabel, rateAmounts, type TaxBasis } from "MageObsidian_Checkout::js/tax-display";
import {
    cartKeyOf,
    leaveSelection,
    PICKUP_CARRIER,
    pickupMethodFor,
    usePickupCarrier,
    type PickupCheckout,
} from "MageObsidian_Checkout::js/pickup-carrier";
import AddressForm from "MageObsidian_Storefront::form/AddressForm";
import SavedAddressPicker from "MageObsidian_Checkout::checkout/SavedAddressPicker";
import ShippingCarrierRenderer from "MageObsidian_Checkout::checkout/ShippingCarrierRenderer";
import type { RegionData } from "MageObsidian_Storefront::js/address";
import { formatCurrency } from "MageObsidian_Storefront::js/currency";

// Shipping step: the shared AddressForm (v-model'd to the store address) plus the
// native shipping rates. Estimating only happens once the address validates; the
// returned methods become a radio group, and continuing persists the address +
// method via shipping-information and advances to payment. All data flows through
// the store, so the order summary stays in sync.
interface DirectoryData {
    countries: Array<{ value: string; label: string }>;
    regions: Record<string, RegionData[]>;
    statesRequired: string[];
    displayAllRegions: boolean;
    defaultCountry: string;
}

interface ShippingLabels {
    addressHeading?: string;
    savedAddress?: string;
    newAddress?: string;
    methodsHeading?: string;
    getRates?: string;
    noRates?: string;
    ratesHint?: string;
    ratesLoading?: string;
    ratesSaving?: string;
    ratesReady?: string;
    saveAddress?: string;
    exclTax?: string;
    inclTax?: string;
    free?: string;
    continue?: string;
    loading?: string;
}

const props = withDefaults(
    defineProps<{
        directory?: DirectoryData;
        labels?: ShippingLabels;
        addressLabels?: Record<string, string>;
        // One-page mode drives rate estimation + shipping-information reactively,
        // so the manual "show rates" / "continue" buttons are hidden.
        hideAdvance?: boolean;
    }>(),
    {
        directory: () => ({ countries: [], regions: {}, statesRequired: [], displayAllRegions: false, defaultCountry: "" }),
        labels: () => ({}),
        addressLabels: () => ({}),
        hideAdvance: false,
    },
);

const checkout = useCheckout();
const { selected: pickupSelected, ready: pickupReady } = usePickupCarrier(checkout as unknown as PickupCheckout);
const addressForm = ref<{ validate: () => boolean; focusField: (field: string) => void } | null>(null);
const markedFields = ref<string[]>([]);

const t = (key: keyof ShippingLabels, fallback: string): string => props.labels?.[key] ?? fallback;

const addressOptions = computed(() => [
    ...checkout.savedAddresses.map((address) => ({ value: String(address.id), label: address.label })),
    { value: "", label: t("newAddress", i18n.$t("Use a new address")) },
]);

const currentAddressValue = computed(() =>
    checkout.selectedAddressId === null ? "" : String(checkout.selectedAddressId),
);
const showAddressForm = computed(
    () => checkout.savedAddresses.length === 0 || checkout.selectedAddressId === null,
);

function pickAddress(value: string): void {
    checkout.selectAddress(value === "" ? null : Number(value));
}

function addressValid(): boolean {
    return addressForm.value ? addressForm.value.validate() : checkout.selectedAddressId !== null;
}

const invalidFields = computed(() =>
    markedFields.value.filter((field) => checkout.missingAddressFields.includes(field)),
);

function focusMissingField(field: string): void {
    if (!showAddressForm.value || pickupSelected.value) {
        return;
    }
    if (!markedFields.value.includes(field)) {
        markedFields.value = [...markedFields.value, field];
    }
    addressForm.value?.focusField(field);
}

defineExpose({ focusMissingField });

function formatPrice(amount: number): string {
    return formatCurrency(checkout.currencyFormat, amount);
}

const rateEntries = (method: ShippingMethod) => rateAmounts(method, checkout.taxDisplay.shipping);
const rateIsFree = (method: ShippingMethod): boolean => rateEntries(method).every((entry) => !entry.amount);
const rateBasisLabel = (basis: TaxBasis): string =>
    basisLabel(basis, { exclTax: props.labels?.exclTax, inclTax: props.labels?.inclTax });

const hasMethods = computed(() => checkout.shippingMethods.length > 0);
const listedMethods = computed(() => checkout.shippingMethods.filter((method) => !checkout.carrierOwned(method.carrier_code)));
const takenOverBy = computed(() => {
    const code = checkout.selectedMethod?.carrier_code ?? "";
    return checkout.carrierOwned(code) ? code : "";
});
const cartKey = computed(() => cartKeyOf(checkout.items));

function methodsOf(code: string): ShippingMethod[] {
    const rated = checkout.shippingMethods.filter((method) => method.carrier_code === code);
    if (rated.length > 0 || code !== PICKUP_CARRIER) {
        return rated;
    }
    const undecided = !checkout.ratesRequested || checkout.loadingRates || pickupSelected.value;
    return undecided ? [pickupMethodFor(code)] : [];
}

const carrierRenderers = computed(() =>
    Object.entries(checkout.shippingRenderers)
        .map(([code, descriptor]) => ({
            code,
            descriptor,
            config: { ...descriptor.config, cartKey: cartKey.value },
            methods: methodsOf(code),
        }))
        .filter((entry) => entry.methods.length > 0),
);
const cartSkus = computed(() =>
    checkout.items.map((item) => item.sku ?? "").filter((sku) => sku !== ""),
);

function leaveCarrier(): void {
    leaveSelection(checkout as unknown as PickupCheckout, listedMethods.value[0]);
}
const waitingForAddress = computed(() => !checkout.ratesRequested && !checkout.loadingRates);
const noRatesFound = computed(
    () => checkout.ratesRequested && !checkout.loadingRates && !hasMethods.value && checkout.error === "",
);

async function getRates(): Promise<void> {
    if (addressValid()) {
        await checkout.estimateShipping();
    }
}

async function toPayment(): Promise<void> {
    if (pickupReady.value || addressValid()) {
        await checkout.saveShipping();
    }
}
</script>

<template>
    <div class="flex flex-col gap-10">
        <section v-if="!pickupSelected" aria-labelledby="shipping-address-heading" data-shipping-address>
            <h3 id="shipping-address-heading" class="mb-5 font-mono text-xs uppercase tracking-label text-ink-soft">
                {{ t("addressHeading", i18n.$t("Shipping Address")) }}
            </h3>
            <SavedAddressPicker
                v-if="checkout.savedAddresses.length > 0"
                data-saved-addresses
                class="mb-6"
                name="checkout-saved-address"
                :legend="t('savedAddress', i18n.$t('Ship To'))"
                :options="addressOptions"
                :current="currentAddressValue"
                @pick="pickAddress"
            />

            <div v-if="showAddressForm" data-address-fields class="flex flex-col gap-5">
                <AddressForm
                    ref="addressForm"
                    v-model="checkout.shippingAddress"
                    :countries="directory.countries"
                    :regions="directory.regions"
                    :states-required="directory.statesRequired"
                    :display-all-regions="directory.displayAllRegions"
                    :labels="addressLabels"
                    :invalid-fields="invalidFields"
                    :rules="checkout.addressRules"
                />
                <label v-if="checkout.canSaveAddress" class="field-check" data-save-address>
                    <input v-model="checkout.saveAddress" type="checkbox" class="field-check__input">
                    <span class="field-check__label">{{ t("saveAddress", i18n.$t("Save this address to my address book")) }}</span>
                </label>
            </div>
            <button
                v-if="!hideAdvance"
                type="button"
                :disabled="checkout.loadingRates"
                :class="['btn btn--outline btn--sm btn--block mt-6 lg:w-fit', checkout.loadingRates && 'is-loading']"
                @click="getRates"
            >
                <span class="btn__label">{{ t("getRates", i18n.$t("Show shipping methods")) }}</span>
                <span v-if="checkout.loadingRates" class="btn__spinner" aria-hidden="true"></span>
            </button>
        </section>

        <section aria-labelledby="shipping-methods-heading">
            <h3 id="shipping-methods-heading" class="mb-4 font-mono text-xs uppercase tracking-label text-ink-soft">
                {{ t("methodsHeading", i18n.$t("Shipping Method")) }}
            </h3>

            <div aria-live="polite" data-rates-status>
                <p v-if="waitingForAddress && !pickupSelected" class="text-sm text-ink-soft">
                    {{ t("ratesHint", i18n.$t("Complete your address to see the shipping options.")) }}
                </p>
                <p v-else-if="checkout.loadingRates" class="flex items-center gap-3 text-sm text-ink-soft">
                    <span class="btn__spinner shrink-0" aria-hidden="true"></span>
                    {{ t("ratesLoading", i18n.$t("Looking for shipping options…")) }}
                </p>
                <p v-else-if="checkout.savingShipping" class="flex items-center gap-3 text-sm text-ink-soft">
                    <span class="btn__spinner shrink-0" aria-hidden="true"></span>
                    {{ t("ratesSaving", i18n.$t("Confirming your shipping choice…")) }}
                </p>
                <p v-else-if="noRatesFound" class="text-sm text-ink-soft">
                    {{ t("noRates", i18n.$t("No shipping options for this address.")) }}
                </p>
                <p v-else-if="hasMethods" class="sr-only">
                    {{ t("ratesReady", i18n.$t("{count} shipping options available.")).replace("{count}", String(checkout.shippingMethods.length)) }}
                </p>
            </div>

            <ShippingCarrierRenderer
                v-for="entry in carrierRenderers"
                :key="entry.code"
                class="mt-4"
                :data-carrier-renderer="entry.code"
                :code="entry.code"
                :component="entry.descriptor.component"
                :methods="entry.methods"
                :selected="takenOverBy === entry.code"
                :config="entry.config"
                :address="checkout.shippingAddress"
                :skus="cartSkus"
                @select="checkout.selectMethod"
                @deselect="leaveCarrier"
                @destination="checkout.setCarrierDestination"
                @failed="checkout.withdrawShippingRenderer"
            />

            <div v-if="listedMethods.length > 0 && takenOverBy === ''" class="mt-4 flex flex-col gap-3" role="radiogroup" :aria-label="t('methodsHeading', i18n.$t('Shipping Method'))">
                <div v-for="method in listedMethods" :key="`${method.carrier_code}_${method.method_code}`">
                    <label
                        class="field-radio-card flex flex-wrap items-center justify-between gap-x-4 gap-y-1"
                    >
                        <span class="field-radio min-w-0">
                            <input
                                type="radio"
                                name="shipping-method"
                                class="field-radio__input"
                                :value="`${method.carrier_code}_${method.method_code}`"
                                :checked="checkout.selectedMethodKey === `${method.carrier_code}_${method.method_code}`"
                                @change="checkout.selectMethod(method)"
                            >
                            <span class="field-radio__label">
                                {{ method.carrier_title }}<span v-if="method.method_title"> — {{ method.method_title }}</span>
                            </span>
                        </span>
                        <span class="flex flex-col items-end font-mono text-sm text-ink" data-rate-price>
                            <template v-if="rateIsFree(method)">{{ t("free", i18n.$t("Free")) }}</template>
                            <template v-else>
                                <span v-for="entry in rateEntries(method)" :key="entry.basis">
                                    <span v-if="rateEntries(method).length > 1" class="text-xs text-ash-500">{{ rateBasisLabel(entry.basis) }}: </span><span :data-basis="entry.basis">{{ formatPrice(entry.amount) }}</span>
                                </span>
                            </template>
                        </span>
                    </label>
                </div>
            </div>

            <button
                v-if="!hideAdvance && (hasMethods || pickupReady)"
                type="button"
                :disabled="checkout.savingShipping || !checkout.selectedMethod || checkout.destinationPending"
                :class="['checkout-cta btn btn--solid btn--lg btn--block mt-8 lg:w-fit', checkout.savingShipping && 'is-loading']"
                @click="toPayment"
            >
                <span class="btn__label">{{ t("continue", i18n.$t("Continue to payment")) }}</span>
                <span v-if="checkout.savingShipping" class="btn__spinner" aria-hidden="true"></span>
            </button>
        </section>

        <p v-if="checkout.error" class="font-mono text-sm text-sale">{{ checkout.error }}</p>
    </div>
</template>
