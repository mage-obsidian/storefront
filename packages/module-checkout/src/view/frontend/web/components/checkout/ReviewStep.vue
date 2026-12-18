<!--
 This file is part of the MageObsidian - Checkout project.

 SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { computed, onMounted, ref, watch } from "vue";
import { useCheckout } from "MageObsidian_Checkout::js/useCheckout";
import Agreements from "MageObsidian_Checkout::checkout/Agreements";
import CheckoutSlot from "MageObsidian_Checkout::checkout/CheckoutSlot";
import { CHECKOUT_SLOT_REVIEW } from "MageObsidian_Checkout::js/checkout-slots";
import { mountReCaptcha } from "MageObsidian_Storefront::js/recaptcha";

interface ReviewLabels {
    couponHeading?: string;
    couponPlaceholder?: string;
    apply?: string;
    remove?: string;
    couponApplied?: string;
    recapHeading?: string;
    email?: string;
    shipping?: string;
    payment?: string;
    placeOrder?: string;
    placing?: string;
    confirmingShipping?: string;
    confirmShipping?: string;
}

const props = withDefaults(defineProps<{ labels?: ReviewLabels }>(), { labels: () => ({}) });

const checkout = useCheckout();
const code = ref("");
const couponBusy = ref(false);

const t = (key: keyof ReviewLabels, fallback: string): string => props.labels?.[key] ?? fallback;

async function withCouponBusy(run: () => Promise<unknown>): Promise<void> {
    if (couponBusy.value) {
        return;
    }
    couponBusy.value = true;
    try {
        await run();
    } finally {
        couponBusy.value = false;
    }
}

async function apply(): Promise<void> {
    await withCouponBusy(async () => {
        if (await checkout.applyCoupon(code.value)) {
            code.value = "";
        }
    });
}

function remove(): Promise<void> {
    return withCouponBusy(() => checkout.removeCoupon());
}

const shippingBusy = computed(() => checkout.savingShipping || checkout.shippingSyncPending);
const shippingPending = computed(() => checkout.shippingDirty || shippingBusy.value);

// The challenge is rendered by the island rather than by the server: this step
// only exists after hydration, and the vendor's widget has to be handed a live
// element. The settings come down with the store-scoped half of the config.
const reCaptchaEl = ref<HTMLElement | null>(null);
const reCaptchaSettings = computed(() => (checkout.reCaptcha ? JSON.stringify(checkout.reCaptcha) : ""));

const couponReCaptchaEl = ref<HTMLElement | null>(null);
const couponReCaptchaSettings = computed(() =>
    checkout.couponReCaptcha ? JSON.stringify(checkout.couponReCaptcha) : "",
);

onMounted(() => {
    if (reCaptchaEl.value) {
        void mountReCaptcha(reCaptchaEl.value).catch(() => undefined);
    }
});

watch(couponReCaptchaEl, (element) => {
    if (element) {
        void mountReCaptcha(element).catch(() => undefined);
    }
}, { flush: "post" });

const paymentTitle = (): string =>
    checkout.paymentMethods.find((m) => m.code === checkout.selectedPayment)?.title ?? checkout.selectedPayment;
</script>

<template>
    <div class="flex flex-col gap-10">
        <section aria-labelledby="coupon-heading">
            <h3 id="coupon-heading" class="mb-4 font-mono text-xs uppercase tracking-label text-ink-soft">
                {{ t("couponHeading", i18n.$t("Discount code")) }}
            </h3>
            <div v-if="checkout.appliedCoupon" class="flex items-center justify-between gap-4 rounded-edge border border-ash-300 bg-alabaster-raised px-4 py-3">
                <span class="font-mono text-sm text-ink">{{ t("couponApplied", i18n.$t("Applied")) }}: {{ checkout.appliedCoupon }}</span>
                <button
                    type="button"
                    :disabled="couponBusy"
                    :aria-busy="couponBusy ? 'true' : undefined"
                    class="font-mono text-eyebrow uppercase tracking-eyebrow text-sale underline disabled:opacity-50"
                    @click="remove"
                >
                    {{ t("remove", i18n.$t("Remove")) }}
                </button>
            </div>
            <form v-else data-recaptcha-managed="1" class="flex flex-col gap-3 sm:flex-row sm:items-start" @submit.prevent="apply">
                <div class="flex flex-1 flex-col gap-1">
                    <label for="coupon-code" class="sr-only">{{ t("couponHeading", i18n.$t("Discount code")) }}</label>
                    <input
                        id="coupon-code"
                        v-model="code"
                        type="text"
                        :placeholder="t('couponPlaceholder', i18n.$t('Enter code'))"
                        :aria-invalid="checkout.couponError ? 'true' : undefined"
                        :aria-describedby="checkout.couponError ? 'coupon-error' : undefined"
                        class="field__control w-full font-mono"
                    >
                    <div
                        v-if="couponReCaptchaSettings"
                        ref="couponReCaptchaEl"
                        class="field-recaptcha"
                        :data-recaptcha="couponReCaptchaSettings"
                    ></div>
                    <p v-if="checkout.couponError" id="coupon-error" role="alert" class="font-mono text-micro text-sale">{{ checkout.couponError }}</p>
                </div>
                <button
                    type="submit"
                    :disabled="couponBusy"
                    :class="['btn btn--outline btn--block shrink-0 sm:w-fit', couponBusy && 'is-loading']"
                >
                    <span class="btn__label">{{ t("apply", i18n.$t("Apply")) }}</span>
                    <span v-if="couponBusy" class="btn__spinner" aria-hidden="true"></span>
                </button>
            </form>
        </section>

        <section aria-labelledby="recap-heading">
            <h3 id="recap-heading" class="mb-4 font-mono text-xs uppercase tracking-label text-ink-soft">
                {{ t("recapHeading", i18n.$t("Order Review")) }}
            </h3>
            <dl class="flex flex-col gap-2 text-sm text-ink-soft">
                <div class="flex gap-2">
                    <dt class="w-24 shrink-0 font-mono text-eyebrow uppercase tracking-eyebrow">{{ t("email", i18n.$t("Email")) }}</dt>
                    <dd class="text-ink">{{ checkout.email }}</dd>
                </div>
                <div v-if="checkout.selectedMethod" class="flex gap-2">
                    <dt class="w-24 shrink-0 font-mono text-eyebrow uppercase tracking-eyebrow">{{ t("shipping", i18n.$t("Shipping")) }}</dt>
                    <dd class="text-ink">{{ checkout.selectedMethod.carrier_title }}<span v-if="checkout.selectedMethod.method_title"> — {{ checkout.selectedMethod.method_title }}</span></dd>
                </div>
                <div v-if="checkout.selectedPayment" class="flex gap-2">
                    <dt class="w-24 shrink-0 font-mono text-eyebrow uppercase tracking-eyebrow">{{ t("payment", i18n.$t("Payment")) }}</dt>
                    <dd class="text-ink">{{ paymentTitle() }}</dd>
                </div>
            </dl>
        </section>

        <Agreements />

        <section
            v-if="checkout.selectedMethodTakesOver"
            :data-checkout-slot-region="CHECKOUT_SLOT_REVIEW"
            aria-live="polite"
        >
            <CheckoutSlot :name="CHECKOUT_SLOT_REVIEW">
                <slot :name="CHECKOUT_SLOT_REVIEW" />
            </CheckoutSlot>
        </section>

        <div
            v-if="reCaptchaSettings"
            ref="reCaptchaEl"
            class="field-recaptcha"
            :data-recaptcha="reCaptchaSettings"
        ></div>

        <div class="checkout-cta flex flex-col gap-3">
            <button
                v-if="checkout.placeOrderAvailable"
                type="button"
                data-place-order
                :disabled="checkout.placingOrder || shippingPending || !checkout.selectedPayment || !checkout.allRequiredAccepted || !checkout.selectedMethodReady"
                class="btn btn--solid btn--lg btn--block lg:w-fit"
                @click="checkout.placeOrder()"
            >
                {{ checkout.placingOrder ? t("placing", i18n.$t("Placing order…")) : t("placeOrder", i18n.$t("Place Order")) }}
            </button>
            <p v-if="shippingPending" data-shipping-pending aria-live="polite" class="font-mono text-xs text-ink-soft">
                {{ shippingBusy
                    ? t("confirmingShipping", i18n.$t("Confirming your shipping details…"))
                    : t("confirmShipping", i18n.$t("Go back to the shipping step to confirm your change.")) }}
            </p>
        </div>

        <p v-if="checkout.orderError" class="font-mono text-sm text-sale">{{ checkout.orderError }}</p>
    </div>
</template>
