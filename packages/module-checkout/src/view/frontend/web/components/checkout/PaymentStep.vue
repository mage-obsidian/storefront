<!--
 This file is part of the MageObsidian - Checkout project.

 SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { ref, computed, useId } from "vue";
import { useCheckout, CheckoutStep } from "MageObsidian_Checkout::js/useCheckout";
import AddressForm from "MageObsidian_Storefront::form/AddressForm";
import PaymentMethodRenderer from "MageObsidian_Checkout::checkout/PaymentMethodRenderer";
import SavedAddressPicker from "MageObsidian_Checkout::checkout/SavedAddressPicker";
import type { RegionData } from "MageObsidian_Storefront::js/address";

interface DirectoryData {
    countries: Array<{ value: string; label: string }>;
    regions: Record<string, RegionData[]>;
    statesRequired: string[];
    displayAllRegions: boolean;
    defaultCountry: string;
}

interface PaymentLabels {
    methodsHeading?: string;
    billingHeading?: string;
    billTo?: string;
    newAddress?: string;
    billingForMethod?: string;
    sameAsShipping?: string;
    noMethods?: string;
    continue?: string;
}

const props = withDefaults(
    defineProps<{
        directory?: DirectoryData;
        labels?: PaymentLabels;
        addressLabels?: Record<string, string>;
        // One-page mode has a single place-order action, so the per-step
        // "Review order" advance button is hidden.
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
const methodRows = computed(() =>
    checkout.offeredMethods.map((method) => ({ method, renderer: checkout.rendererFor(method.code) })),
);
const billingForm = ref<{ validate: () => boolean } | null>(null);
const blockerId = useId();
const blocker = ref<HTMLElement | null>(null);
const methodGroup = ref<HTMLElement | null>(null);
const t = (key: keyof PaymentLabels, fallback: string): string => props.labels?.[key] ?? fallback;

// Native parity for `checkout/options/display_billing_address_on`: value 0
// ("Payment Method", the default) attaches billing to the chosen method, so it
// only surfaces once a method is picked; value 1 ("Payment Page") shows one
// shared form regardless. `displayBillingOnPayment` is true for the per-method case.
const selectedMethodTitle = computed(
    () => checkout.offeredMethods.find((m) => m.code === checkout.selectedPayment)?.title ?? "",
);
const billingVisible = computed(() => !checkout.displayBillingOnPayment || checkout.selectedPayment !== "");

const billingOptions = computed(() => [
    ...checkout.savedAddresses.map((address) => ({ value: String(address.id), label: address.label })),
    { value: "", label: t("newAddress", i18n.$t("Use a new address")) },
]);
const billingValue = computed(() =>
    checkout.selectedBillingAddressId === null ? "" : String(checkout.selectedBillingAddressId),
);
const showSavedBilling = computed(() => !checkout.sameAsShipping && checkout.savedAddresses.length > 0);
const showBillingForm = computed(
    () => !checkout.sameAsShipping && (!showSavedBilling.value || checkout.selectedBillingAddressId === null),
);

function pickBilling(value: string): void {
    checkout.selectBillingAddress(value === "" ? null : Number(value));
}

const isBlocked = computed(() => !checkout.selectedPayment || !checkout.selectedMethodReady);
const showBlocker = computed(() => Boolean(checkout.selectedPayment) && !checkout.selectedMethodReady);

function focusBlocker(): void {
    if (blocker.value) {
        blocker.value.focus();
        return;
    }
    methodGroup.value?.querySelector<HTMLElement>("input, button, [tabindex]")?.focus();
}

function toReview(): void {
    if (isBlocked.value) {
        focusBlocker();
        return;
    }
    if (!showBillingForm.value || billingForm.value?.validate()) {
        checkout.goToStep(CheckoutStep.Review);
    }
}
</script>

<template>
    <div class="flex flex-col gap-10">
        <section aria-labelledby="payment-methods-heading">
            <h3 id="payment-methods-heading" class="mb-4 font-mono text-xs uppercase tracking-label text-ink-soft">
                {{ t("methodsHeading", i18n.$t("Payment Method")) }}
            </h3>
            <p v-if="checkout.offeredMethods.length === 0" class="font-mono text-sm text-ink-soft">
                {{ t("noMethods", i18n.$t("No payment methods available.")) }}
            </p>
            <div v-else ref="methodGroup" class="flex flex-col gap-3" role="radiogroup" :aria-label="t('methodsHeading', i18n.$t('Payment Method'))">
                <template v-for="{ method, renderer } in methodRows" :key="method.code">
                    <PaymentMethodRenderer
                        v-if="renderer"
                        :data-payment-renderer="method.code"
                        :code="method.code"
                        :title="method.title"
                        :component="renderer.component"
                        :scripts="renderer.scripts"
                        :selected="checkout.selectedPayment === method.code"
                        :config="checkout.configFor(method.code)"
                        :customer-data="checkout.dataFor(method.code)"
                        @select="checkout.selectPayment(method.code)"
                        @state="(patch) => checkout.declareMethodState(method.code, patch)"
                        @failed="checkout.withdrawMethod"
                    />
                    <label v-else class="field-radio-card field-radio">
                        <input
                            type="radio"
                            name="payment-method"
                            class="field-radio__input"
                            :value="method.code"
                            :checked="checkout.selectedPayment === method.code"
                            @change="checkout.selectPayment(method.code)"
                        >
                        <span class="field-radio__label">{{ method.title }}</span>
                    </label>
                </template>
            </div>
        </section>

        <section v-if="billingVisible" aria-labelledby="billing-heading">
            <h3 id="billing-heading" class="mb-4 font-mono text-xs uppercase tracking-label text-ink-soft">
                {{ t("billingHeading", i18n.$t("Billing Address")) }}
            </h3>
            <p
                v-if="checkout.displayBillingOnPayment && selectedMethodTitle"
                class="mb-4 font-mono text-xs text-ink-soft"
            >
                {{ t("billingForMethod", i18n.$t("For {method}")).replace("{method}", selectedMethodTitle) }}
            </p>
            <label class="field-check mb-5">
                <input v-model="checkout.sameAsShipping" type="checkbox" class="field-check__input">
                <span class="field-check__label">{{ t("sameAsShipping", i18n.$t("Same as shipping address")) }}</span>
            </label>
            <SavedAddressPicker
                v-if="showSavedBilling"
                data-billing-saved-addresses
                class="mb-5"
                name="checkout-saved-billing-address"
                :legend="t('billTo', i18n.$t('Bill to'))"
                :options="billingOptions"
                :current="billingValue"
                @pick="pickBilling"
            />
            <div v-if="showBillingForm" data-billing-address-fields>
                <AddressForm
                    ref="billingForm"
                    v-model="checkout.billingAddress"
                    :countries="directory.countries"
                    :regions="directory.regions"
                    :states-required="directory.statesRequired"
                    :display-all-regions="directory.displayAllRegions"
                    :labels="addressLabels"
                    :rules="checkout.addressRules"
                />
            </div>
        </section>

        <p
            v-if="showBlocker"
            :id="blockerId"
            ref="blocker"
            tabindex="-1"
            data-method-blocker
            role="alert"
            class="font-mono text-sm text-sale"
        >
            {{ checkout.selectedMethodBlocker }}
        </p>

        <button
            v-if="!hideAdvance"
            type="button"
            :aria-disabled="isBlocked ? 'true' : undefined"
            :aria-describedby="isBlocked && showBlocker ? blockerId : undefined"
            class="checkout-cta btn btn--solid btn--lg btn--block lg:w-fit"
            @click="toReview"
        >
            {{ t("continue", i18n.$t("Review Order")) }}
        </button>
    </div>
</template>
