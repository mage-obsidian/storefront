<!--
 This file is part of the MageObsidian - Checkout project.

 SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch, watchEffect } from "vue";
import { useCheckout, CheckoutStep, type CheckoutItem } from "MageObsidian_Checkout::js/useCheckout";
import { basisLabel, type TotalRow } from "MageObsidian_Checkout::js/tax-display";
import { useCustomerData } from "MageObsidian_ModernFrontend::js/customer-data";
import StepRail from "MageObsidian_Checkout::checkout/StepRail";
import Icon from "MageObsidian_ModernFrontend::elements/Icon";
import { addressFieldLabel, type RegionData } from "MageObsidian_Storefront::js/address";

const PRIVATE_SECTION = "obsidian-checkout";
const BYPASS_PARAM = "obsidian_shell";
const PRIVATE_TIMEOUT_MS = 8000;
const SECTION_STORAGE_KEY = "mage-cache-storage";
const CROSS_TAB_STORAGE_KEYS = new Set([
    SECTION_STORAGE_KEY,
    `${SECTION_STORAGE_KEY}-section-version`,
    `${SECTION_STORAGE_KEY}-session`,
    `${SECTION_STORAGE_KEY}-website`,
]);

// Root of the Vue one-page checkout, replacing Magento's Knockout flow. It mounts
// eager (it IS the page) and is seeded from the server-primed CheckoutConfig +
// DirectoryData, so the step rail and order summary paint with zero REST
// round-trips. The per-step UIs are code-split (dynamic import) so a shopper only
// downloads the step they reach.
interface DirectoryData {
    countries: Array<{ value: string; label: string }>;
    regions: Record<string, RegionData[]>;
    statesRequired: string[];
    displayAllRegions: boolean;
    defaultCountry: string;
}

const props = withDefaults(
    defineProps<{
        config?: Record<string, unknown>;
        directory?: DirectoryData;
        paymentRenderers?: Record<string, { component: string }>;
        shippingRenderers?: Record<string, { component: string; config?: Record<string, unknown> }>;
        withdrawnMethods?: string[];
        loginUrl?: string;
        labels?: Record<string, string>;
        identificationLabels?: Record<string, string>;
        shippingLabels?: Record<string, string>;
        paymentLabels?: Record<string, string>;
        reviewLabels?: Record<string, string>;
        addressLabels?: Record<string, string>;
    }>(),
    {
        config: () => ({}),
        directory: () => ({ countries: [], regions: {}, statesRequired: [], displayAllRegions: false, defaultCountry: "" }),
        paymentRenderers: () => ({}),
        shippingRenderers: () => ({}),
        withdrawnMethods: () => [],
        loginUrl: "",
        labels: () => ({}),
        identificationLabels: () => ({}),
        shippingLabels: () => ({}),
        paymentLabels: () => ({}),
        reviewLabels: () => ({}),
        addressLabels: () => ({}),
    },
);

const IdentificationStep = defineAsyncComponent(
    () => import("MageObsidian_Checkout::checkout/IdentificationStep"),
);
const ShippingStep = defineAsyncComponent(() => import("MageObsidian_Checkout::checkout/ShippingStep"));
const PaymentStep = defineAsyncComponent(() => import("MageObsidian_Checkout::checkout/PaymentStep"));
const ReviewStep = defineAsyncComponent(() => import("MageObsidian_Checkout::checkout/ReviewStep"));
const OnePageCheckout = defineAsyncComponent(() => import("MageObsidian_Checkout::checkout/OnePageCheckout"));

const checkout = useCheckout();
const customerData = useCustomerData();

// Cached, the props carry only the store-scoped half and the quote arrives through
// customer-data; uncached, the whole config is inlined. Seed from whichever has it.
checkout.initPublic({
    ...props.config,
    paymentRenderers: props.paymentRenderers,
    shippingRenderers: props.shippingRenderers,
    withdrawnMethods: props.withdrawnMethods,
    defaultCountry: props.directory.defaultCountry,
    statesRequired: props.directory.statesRequired,
});
const quoteWasInlined = Boolean(props.config?.quote);
if (quoteWasInlined) {
    checkout.applyPrivate(props.config);
}

// The version cookie only moves on POST, and a currency switch is a GET.
let revalidated = false;

function belongsToThisPage(section): boolean {
    const stamp = section?.context;
    if (!stamp || !props.config?.currencyCode) {
        return true;
    }

    return stamp.storeCode === props.config.storeCode && stamp.currencyCode === props.config.currencyCode;
}

function evictTabPrivateSection(): void {
    try {
        if (typeof sessionStorage === "undefined") {
            return;
        }
        const raw = sessionStorage.getItem(SECTION_STORAGE_KEY);
        if (!raw) {
            return;
        }
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            sessionStorage.removeItem(SECTION_STORAGE_KEY);
            return;
        }
        const map = parsed as Record<string, unknown>;
        delete map[PRIVATE_SECTION];
        if (Object.keys(map).length === 0) {
            sessionStorage.removeItem(SECTION_STORAGE_KEY);
        } else {
            sessionStorage.setItem(SECTION_STORAGE_KEY, JSON.stringify(map));
        }
    } catch {
        return;
    }
}

let preReloadStaleSection: Record<string, unknown> | null =
    !quoteWasInlined && customerData.isStale() ? customerData.section(PRIVATE_SECTION) : null;
let reloadInFlight = false;
const privateIsFresh = ref(quoteWasInlined);

function requestPrivateReload(): void {
    if (reloadInFlight) {
        return;
    }
    reloadInFlight = true;
    privateIsFresh.value = false;
    void customerData.reload([PRIVATE_SECTION]).then(
        () => {
            reloadInFlight = false;
            privateIsFresh.value = true;
        },
        () => {
            reloadInFlight = false;
        },
    );
}

if (!quoteWasInlined) {
    requestPrivateReload();
}

function handleCrossTabStorage(event: StorageEvent): void {
    if (event.key !== null && !CROSS_TAB_STORAGE_KEYS.has(event.key)) {
        return;
    }
    evictTabPrivateSection();
    revalidated = false;
    preReloadStaleSection = customerData.section(PRIVATE_SECTION);
    requestPrivateReload();
}

if (typeof window !== "undefined") {
    window.addEventListener("storage", handleCrossTabStorage);
}

watchEffect(() => {
    const section = customerData.section(PRIVATE_SECTION);
    if (!section || !privateIsFresh.value) {
        return;
    }
    if (preReloadStaleSection !== null && section !== preReloadStaleSection) {
        preReloadStaleSection = null;
    }
    if (customerData.isStale() && preReloadStaleSection !== null) {
        return;
    }
    if (!belongsToThisPage(section) && !revalidated) {
        revalidated = true;
        void customerData.reload([PRIVATE_SECTION]);
        return;
    }
    checkout.applyPrivate(section);
});

// A shared shell cannot run Magento's server-side empty-cart redirect, so restore
// its destination here once the quote is known.
let leaving = false;
watchEffect(() => {
    if (leaving || !checkout.ready || checkout.itemCount > 0) {
        return;
    }
    leaving = true;
    window.location.assign(`${props.config?.baseUrl ?? ""}checkout/cart/`);
});

const isOnePage = computed(() => checkout.layout === "onepage");

let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

/** All-or-nothing: never leave a checkout that cannot know the cart. */
function fallbackToUncachedPage(): void {
    if (checkout.ready) {
        return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set(BYPASS_PARAM, "0");
    window.location.assign(url.toString());
}

onMounted(() => {
    // On the cached path the batch already refetches `cart`; a second request
    // serialises behind it on the PHP session lock.
    if (quoteWasInlined) {
        customerData.reload(["cart"]);
    }

    if (checkout.ready || window.location.search.includes(`${BYPASS_PARAM}=0`)) {
        return;
    }
    fallbackTimer = setTimeout(fallbackToUncachedPage, PRIVATE_TIMEOUT_MS);
});

onUnmounted(() => {
    if (typeof window !== "undefined") {
        window.removeEventListener("storage", handleCrossTabStorage);
    }
    if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
    }
});

const t = (key: string, fallback: string): string => props.labels?.[key] ?? fallback;

watchEffect(() => {
    checkout.taxLabels = {
        subtotalExcl: props.labels?.subtotalExcl,
        subtotalIncl: props.labels?.subtotalIncl,
        shippingExcl: props.labels?.shippingExcl,
        shippingIncl: props.labels?.shippingIncl,
        fixedTax: props.labels?.fixedTax,
    };
});

const taxBasisLabel = (basis: string): string =>
    basisLabel(basis === "incl" ? "incl" : "excl", { exclTax: props.labels?.exclTax, inclTax: props.labels?.inclTax });

const lineTotals = (item: CheckoutItem): Array<[string, string]> =>
    Object.entries(item.rowTotals ?? { [checkout.taxDisplay.price === "incl" ? "incl" : "excl"]: item.rowTotal ?? "" });

const totalRowClass = (row: TotalRow): string => {
    if (row.emphasised === true || row.code === "grand_total") {
        return "border-t border-ash-200 pt-2 text-base text-ink";
    }
    return row.detail ? "pl-4 text-xs text-ash-500" : "text-ink-soft";
};

const steps = computed(() => {
    const raw = [
        { key: CheckoutStep.Identification, label: t("stepIdentification", i18n.$t("Identification")) },
        { key: CheckoutStep.Shipping, label: t("stepShipping", i18n.$t("Shipping")) },
        { key: CheckoutStep.Payment, label: t("stepPayment", i18n.$t("Payment")) },
        { key: CheckoutStep.Review, label: t("stepReview", i18n.$t("Order Review")) },
    ];
    const current = checkout.stepIndex;
    const furthest = checkout.furthestStepIndex;

    return raw.map((step, index) => {
        const blocked = step.key === CheckoutStep.Identification && checkout.isLoggedIn;
        return {
            ...step,
            index,
            done: index <= furthest && index !== current,
            active: index === current,
            reachable: index <= furthest && index !== current && !blocked,
        };
    });
});

const currentStepLabel = computed(
    () => steps.value.find((s) => s.key === checkout.step)?.label ?? "",
);

const pageRoot = ref<HTMLElement | null>(null);
const stepHeading = ref<HTMLElement | null>(null);
const errorSummary = ref<HTMLElement | null>(null);
const announcement = ref("");

watch(
    () => checkout.step,
    () => {
        if (isOnePage.value) {
            return;
        }
        void nextTick(() => {
            stepHeading.value?.focus({ preventScroll: false });
            const current = steps.value.find((s) => s.active);
            if (current) {
                announcement.value = t("stepAnnouncement", i18n.$t("Step {current} of {total}: {label}"))
                    .replace("{current}", String(current.index + 1))
                    .replace("{total}", String(steps.value.length))
                    .replace("{label}", current.label);
            }
        });
    },
);

const errorMessages = computed(() =>
    Array.from(new Set([checkout.error, checkout.orderError].filter((m) => m !== ""))),
);

const errorFields = computed(() => {
    if (errorMessages.value.length === 0) {
        return [];
    }
    const fields = checkout.missingAddressFields.map((key) => ({
        key,
        label: addressFieldLabel(key, props.addressLabels),
    }));
    if (!checkout.emailReady) {
        fields.unshift({ key: "email", label: props.identificationLabels?.email ?? i18n.$t("Email address") });
    }

    return fields;
});

function focusField(key: string): void {
    const suffix = key === "street0" ? "street" : key;
    const control =
        key === "email"
            ? document.getElementById("checkout-email")
            : pageRoot.value?.querySelector<HTMLElement>(`[id$="-${suffix}"]`);
    control?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    control?.focus();
}

watch(
    () => errorMessages.value.length > 0,
    (present) => {
        if (present) {
            void nextTick(() => errorSummary.value?.focus());
        }
    },
);
const isEmpty = computed(() => checkout.ready && checkout.itemCount === 0);
const summaryOpen = ref(false);
const summaryDocked = computed(() => checkout.ready && !isEmpty.value);
const grandTotalLabel = computed(() => {
    const segment = checkout.totalSegments.find((s) => s.code === "grand_total");
    return segment?.value != null ? checkout.formatTotal(segment.value) : checkout.grandTotal;
});
</script>

<template>
    <div ref="pageRoot" class="checkout-page shell pb-10 pt-6 md:pt-10">
        <div
            v-if="!isOnePage"
            class="sr-only"
            role="status"
            aria-live="polite"
            data-checkout-step-announcer
        >{{ announcement }}</div>

        <div
            v-if="errorMessages.length > 0"
            ref="errorSummary"
            role="alert"
            tabindex="-1"
            data-checkout-error-summary
            aria-labelledby="checkout-error-summary-heading"
            class="form-banner mb-6"
        >
            <p id="checkout-error-summary-heading">{{ t("errorSummary", i18n.$t("Please review the following:")) }}</p>
            <ul class="mt-2 flex flex-col gap-1">
                <li v-for="message in errorMessages" :key="message">{{ message }}</li>
                <li v-for="field in errorFields" :key="field.key">
                    <button
                        type="button"
                        class="underline underline-offset-4"
                        :data-error-field="field.key"
                        @click="focusField(field.key)"
                    >
                        {{ field.label }}
                    </button>
                </li>
            </ul>
        </div>

        <StepRail
            v-if="!isOnePage"
            class="mb-10"
            :steps="steps"
            :label="t('steps', i18n.$t('Checkout steps'))"
            :done-label="t('stepDone', i18n.$t('completed'))"
            :current-label="t('stepCurrent', i18n.$t('current step'))"
            @go="(s) => checkout.goToStep(s.key)"
        />

        <div class="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_360px]">
            <OnePageCheckout
                v-if="isOnePage"
                :directory="directory"
                :login-url="loginUrl"
                :labels="labels"
                :identification-labels="identificationLabels"
                :shipping-labels="shippingLabels"
                :payment-labels="paymentLabels"
                :review-labels="reviewLabels"
                :address-labels="addressLabels"
            />
            <section
                v-else
                aria-labelledby="checkout-step-heading"
                class="rounded-edge border border-ash-200 bg-alabaster-raised p-6 md:p-8"
            >
                <h2 id="checkout-step-heading" ref="stepHeading" tabindex="-1" class="mb-6 font-display text-2xl text-ink focus:outline-none">
                    {{ currentStepLabel }}
                </h2>

                <IdentificationStep
                    v-if="checkout.step === CheckoutStep.Identification"
                    :login-url="loginUrl"
                    :labels="identificationLabels"
                />
                <ShippingStep
                    v-else-if="checkout.step === CheckoutStep.Shipping"
                    :directory="directory"
                    :labels="shippingLabels"
                    :address-labels="addressLabels"
                />
                <PaymentStep
                    v-else-if="checkout.step === CheckoutStep.Payment"
                    :directory="directory"
                    :labels="paymentLabels"
                    :address-labels="addressLabels"
                />
                <ReviewStep
                    v-else-if="checkout.step === CheckoutStep.Review"
                    :labels="reviewLabels"
                />
            </section>

            <!-- Placed explicitly: the sibling is an async component that renders
                 nothing until its chunk lands, so auto-placement would seat the
                 summary in the first column and then shift it a full column over. -->
            <aside
                aria-labelledby="checkout-summary-heading"
                class="checkout-summary rounded-edge border border-ash-200 bg-alabaster-raised lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1 lg:max-h-[calc(100dvh-8rem)] lg:self-start lg:overflow-y-auto"
                :data-docked="summaryDocked ? '' : null"
                :data-open="summaryOpen ? '' : null"
            >
                <div id="checkout-summary-panel" class="checkout-summary__panel flex flex-col gap-6 p-6">
                    <h2 id="checkout-summary-heading" class="font-mono text-xs uppercase tracking-label text-ink-soft">
                        {{ t('summary', i18n.$t('Order Summary')) }}
                    </h2>

                    <p v-if="isEmpty" class="text-ink-soft">{{ t('empty', i18n.$t('Your bag is empty.')) }}</p>

                    <ul v-else class="divide-y divide-ash-200 border-y border-ash-200">
                        <li v-for="item in checkout.visibleItems" :key="item.id" class="flex gap-3 py-4">
                            <span class="block h-16 w-14 shrink-0 overflow-hidden rounded-edge bg-ash-100">
                                <img
                                    v-if="item.image"
                                    :src="item.image"
                                    :alt="item.name"
                                    class="h-full w-full object-cover"
                                    loading="lazy"
                                    width="56"
                                    height="64"
                                >
                            </span>
                            <span class="flex min-w-0 flex-1 flex-col">
                                <span class="truncate text-sm text-ink">{{ item.name }}</span>
                                <ul
                                    v-if="item.options && item.options.length"
                                    data-item-options
                                    class="mt-0.5 flex flex-col gap-0.5 text-xs text-ink-soft"
                                >
                                    <li v-for="option in item.options" :key="option.label" class="truncate">
                                        {{ option.label }}: {{ option.value }}
                                    </li>
                                </ul>
                                <span class="mt-0.5 font-mono text-xs text-ink-soft">× {{ item.qty }}</span>
                            </span>
                            <span class="flex shrink-0 flex-col items-end font-mono text-sm text-ink" data-summary-line-total>
                                <span v-for="[basis, value] in lineTotals(item)" :key="basis">
                                    <span v-if="lineTotals(item).length > 1" class="text-xs text-ash-500">{{ taxBasisLabel(basis) }}: </span><span :data-basis="basis">{{ value }}</span>
                                </span>
                            </span>
                        </li>
                    </ul>

                    <p v-if="checkout.hiddenItemCount > 0" class="font-mono text-xs text-ink-soft">
                        {{ t('moreItems', i18n.$t('+ {count} more item(s)')).replace('{count}', String(checkout.hiddenItemCount)) }}
                    </p>

                    <dl v-if="checkout.totalRows.length > 0" class="flex flex-col gap-2 font-mono text-sm">
                        <div
                            v-for="row in checkout.totalRows"
                            :key="`${row.code}-${row.label}`"
                            :data-total-row="row.code"
                            class="flex justify-between"
                            :class="totalRowClass(row)"
                        >
                            <dt>{{ row.label }}</dt>
                            <dd>{{ row.amount === null ? '—' : checkout.formatTotal(row.amount) }}</dd>
                        </div>
                    </dl>
                    <dl v-else class="flex flex-col gap-2 font-mono text-sm">
                        <div class="flex justify-between text-ink-soft">
                            <dt>{{ t('subtotal', i18n.$t('Subtotal')) }}</dt>
                            <dd>{{ checkout.subtotal }}</dd>
                        </div>
                        <div class="flex justify-between border-t border-ash-200 pt-2 text-base text-ink">
                            <dt>{{ t('total', i18n.$t('Total')) }}</dt>
                            <dd>{{ checkout.grandTotal }}</dd>
                        </div>
                    </dl>
                </div>

                <button
                    v-if="summaryDocked"
                    type="button"
                    data-total-bar
                    class="checkout-total-bar"
                    aria-controls="checkout-summary-panel"
                    :aria-expanded="summaryOpen ? 'true' : 'false'"
                    @click="summaryOpen = !summaryOpen"
                >
                    <span class="checkout-total-bar__label">
                        {{ summaryOpen ? t('hideSummary', i18n.$t('Hide summary')) : t('showSummary', i18n.$t('Show summary')) }}
                        <span class="checkout-total-bar__count">{{ t('barItems', i18n.$t('{count} items')).replace('{count}', String(checkout.itemCount)) }}</span>
                    </span>
                    <span class="checkout-total-bar__value">
                        {{ grandTotalLabel }}
                        <Icon :name="summaryOpen ? 'chevron-down' : 'chevron-up'" :size="16" />
                    </span>
                </button>
            </aside>
        </div>
    </div>
</template>
