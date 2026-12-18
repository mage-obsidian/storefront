<!--
 This file is part of the MageObsidian - InstantPurchase project.

 SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { ref, computed } from "vue";
import { createInstantPurchase } from "MageObsidian_InstantPurchase::js/useInstantPurchase";

interface Labels {
    button?: string;
    confirm?: string;
    cancel?: string;
    paying?: string;
    placing?: string;
    shipping?: string;
    method?: string;
}

const props = withDefaults(
    defineProps<{
        purchaseUrl: string;
        productId?: number | string | null;
        buttonText?: string;
        labels?: Labels;
    }>(),
    { productId: null, buttonText: () => i18n.$t("Instant Purchase"), labels: () => ({}) },
);

const ip = createInstantPurchase(props.purchaseUrl, document, undefined, props.productId);
const confirming = ref(false);
const placing = ref(false);
const message = ref("");

const t = (key: keyof Labels, fallback: string): string => props.labels?.[key] ?? fallback;
const label = computed(() => props.buttonText || t("button", i18n.$t("Instant Purchase")));

async function confirm(): Promise<void> {
    placing.value = true;
    message.value = "";
    try {
        const result = await ip.placeOrder();
        message.value = result.message;
        if (result.ok) {
            confirming.value = false;
        }
    } finally {
        placing.value = false;
    }
}
</script>

<template>
    <div v-if="ip.available.value" class="pdp__instant-purchase mt-4">
        <button
            v-if="!confirming"
            type="button"
            class="btn btn--outline btn--lg btn--block"
            @click="confirming = true"
        >
            {{ label }}
        </button>

        <div v-else class="rounded-edge border border-ink/40 bg-alabaster-raised p-4">
            <dl class="flex flex-col gap-1 font-mono text-eyebrow uppercase tracking-mono text-ink-soft">
                <div v-if="ip.data.value.paymentToken" class="flex justify-between gap-3">
                    <dt>{{ t("paying", i18n.$t("Paying with")) }}</dt>
                    <dd class="text-ink">{{ ip.data.value.paymentToken.summary }}</dd>
                </div>
                <div v-if="ip.data.value.shippingAddress" class="flex justify-between gap-3">
                    <dt>{{ t("shipping", i18n.$t("Shipping To")) }}</dt>
                    <dd class="text-ink">{{ ip.data.value.shippingAddress.summary }}</dd>
                </div>
                <div v-if="ip.data.value.shippingMethod" class="flex justify-between gap-3">
                    <dt>{{ t("method", i18n.$t("Via")) }}</dt>
                    <dd class="text-ink">{{ ip.data.value.shippingMethod.summary }}</dd>
                </div>
            </dl>
            <div class="mt-4 flex gap-3">
                <button
                    type="button"
                    :disabled="placing"
                    class="btn btn--solid btn--sm flex-1"
                    @click="confirm"
                >
                    {{ placing ? t("placing", i18n.$t("Placing order…")) : t("confirm", i18n.$t("Place order now")) }}
                </button>
                <button
                    type="button"
                    :disabled="placing"
                    class="font-mono text-eyebrow uppercase tracking-label text-ink-soft underline-offset-4 hover:text-ink hover:underline disabled:opacity-60"
                    @click="confirming = false"
                >
                    {{ t("cancel", i18n.$t("Cancel")) }}
                </button>
            </div>
        </div>

        <p v-if="message" class="mt-2 font-mono text-xs text-ink-soft" role="status">{{ message }}</p>
    </div>
</template>
