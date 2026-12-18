<!--
 This file is part of the MageObsidian - Checkout project.

 SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { computed, nextTick, ref, watch, onMounted, onBeforeUnmount, useId } from "vue";
import Drawer from "MageObsidian_Storefront::elements/Drawer";
import Icon from "MageObsidian_ModernFrontend::elements/Icon";
import events from "MageObsidian_ModernFrontend::js/events";
import { useCustomerData } from "MageObsidian_ModernFrontend::js/customer-data";
import { list, num, shape, text, type Decoded } from "MageObsidian_ModernFrontend::js/payload";
import { CART_DOMAIN, CartOperation, useCart, type CartEvent } from "MageObsidian_Storefront::js/useCart";
import { MutationPhase, mutationEvent } from "mage-obsidian/runtime/mutationEvent.ts";
import { useValueFlash } from "MageObsidian_Storefront::js/useValueFlash";
import { notify, NotificationTone } from "MageObsidian_Storefront::js/notifications";
import { readUxRuntimeConfig } from "mage-obsidian/runtime/uxConfig.ts";
import { createCartQueue } from "MageObsidian_Checkout::js/cart-queue";
import { checkoutDestination } from "MageObsidian_Checkout::js/guest-checkout-gate";

// Off-canvas mini-cart. Presentation reuses the foundation's shared Drawer; the
// contents come from Magento's `cart` customer-data section (reactive, FPC-safe),
// and quantity/removal delegate to useCart's native sidebar endpoints. The trigger
// is the header's [data-minicart-trigger] link: with no JS it navigates to the
// cart page; here we intercept it to open the drawer instead.
// Magento's cart section emits a plain string for configurable/custom options
// but an array (one entry per selection) for bundle/downloadable, and bundle
// values carry trusted price markup.
const optionValue = (value: unknown): string | string[] =>
    Array.isArray(value) ? list(text(""))(value) : text("")(value);

const cartItem = shape({
    item_id: text(""),
    qty: num(0),
    product_name: text(undefined),
    product_url: text(undefined),
    product_price: text(undefined),
    product_image: shape({ src: text(undefined), alt: text(undefined) }),
    configure_url: text(undefined),
    options: list(shape({ label: text(""), value: optionValue })),
});

const cartSection = shape({ items: list(cartItem), summary_count: num(0), subtotal: text("") });

type CartItem = NonNullable<Decoded<typeof cartItem>>;

const CART_SECTION = "cart";
const CART_PAGE_ROOT = "[data-cart-root]";
const ADD_BEFORE = mutationEvent(CART_DOMAIN, CartOperation.Add, MutationPhase.Before);
const ADD_AFTER = mutationEvent(CART_DOMAIN, CartOperation.Add, MutationPhase.After);
const ADDED_HIGHLIGHT_MS = 1800;
const LIVE_MESSAGE_MS = 4000;
const MAX_PENDING_ADDS = 4;

const props = withDefaults(
    defineProps<{
        cartUrl: string;
        checkoutUrl: string;
        updateUrl: string;
        removeUrl: string;
        signInUrl?: string;
        enabled?: boolean;
        maxItems?: number;
        labels?: Record<string, string>;
        footerItems?: Array<{ id?: string; label?: string; url?: string }>;
    }>(),
    { enabled: true, maxItems: 0, labels: () => ({}), footerItems: () => [] },
);

const customerData = useCustomerData();
const cart = useCart();
const ux = readUxRuntimeConfig();

const section = computed(() => cartSection(customerData.section(CART_SECTION)));
const allItems = computed(() => section.value?.items ?? []);
const items = computed(() => (props.maxItems > 0 ? allItems.value.slice(0, props.maxItems) : allItems.value));
const hiddenLines = computed(() => allItems.value.length - items.value.length);
const shownOfTotal = computed(() =>
    (props.labels.showing ?? "%1 of %2").replace("%1", String(items.value.length)).replace("%2", String(allItems.value.length)),
);
const count = computed(() => section.value?.summary_count ?? 0);
const subtotal = computed(() => section.value?.subtotal ?? "");
const isEmpty = computed(() => allItems.value.length === 0);
const checkoutHref = computed(() => checkoutDestination(props.checkoutUrl, props.signInUrl));

const SAFE_FOOTER_URL = /^(\/(?!\/)|https?:\/\/)/i;
const footer = computed(() =>
    (Array.isArray(props.footerItems) ? props.footerItems : []).flatMap((entry, position) => {
        const label = typeof entry?.label === "string" ? entry.label.trim() : "";
        if (label === "") {
            return [];
        }
        const url = typeof entry.url === "string" && SAFE_FOOTER_URL.test(entry.url.trim()) ? entry.url.trim() : "";
        return [{ id: String(entry.id || position), label, url }];
    }),
);

const open = ref(false);
const pending = ref<Array<number | string>>([]);
const bumped = ref<number | string | null>(null);
const added = ref<Set<string>>(new Set());
const liveMessage = ref("");

const syncing = computed(() => pending.value.length > 0);
const subtotalFlashing = useValueFlash(() => subtotal.value);

const drawerId = `minicart-${useId()}`;

const isPending = (item: CartItem): boolean => pending.value.includes(item.item_id);
const isAdded = (item: CartItem): boolean => added.value.has(String(item.item_id));

const itemsSummary = computed(() => {
    const template =
        count.value === 1
            ? (props.labels.itemsOne ?? "%1 item in your bag")
            : (props.labels.itemsOther ?? "%1 items in your bag");
    return template.replace("%1", String(count.value));
});

// Flatten the option value (array for bundle/downloadable) and drop any price
// markup to a plain, escaped string — same as the bag page does server-side.
function optionText(value: string | string[]): string {
    const joined = Array.isArray(value) ? value.join(", ") : String(value ?? "");
    return joined.replace(/<[^>]*>/g, "");
}

function unitsOf(item: CartItem): number {
    return ux.summaryCountsQty ? Math.max(1, Number(item.qty) || 1) : 1;
}

function project(nextItems: CartItem[], countDelta: number): void {
    customerData.patch(CART_SECTION, {
        items: nextItems,
        summary_count: Math.max(0, count.value + countDelta),
    });
}

function bump(itemId: number | string): void {
    bumped.value = itemId;
    setTimeout(() => {
        if (bumped.value === itemId) {
            bumped.value = null;
        }
    }, 250);
}

async function run(
    item: CartItem,
    optimistic: () => void,
    mutate: () => Promise<{ ok: boolean; message?: string }>,
): Promise<void> {
    if (isPending(item)) {
        return;
    }
    pending.value = [...pending.value, item.item_id];
    const rollback = customerData.snapshot([CART_SECTION]);
    if (ux.optimistic) {
        optimistic();
    }

    try {
        const { ok, message } = await mutate();
        if (!ok) {
            customerData.restore(rollback);
            // The rollback is the instant part; the reload lands after it so the
            // server has the last word — it may have clamped the quantity rather
            // than rejected it outright.
            void customerData.reload([CART_SECTION]);
            void notify(message ?? props.labels.updateFailed ?? i18n.$t("Could not update your bag"), NotificationTone.Warning);
        }
    } finally {
        pending.value = pending.value.filter((id) => id !== item.item_id);
    }
}

// Quantity is coalesced, not gated: holding down (+) used to drop every click
// after the first while the request was in flight.
const qtyQueue = createCartQueue({
    updateQty: async (key, qty) => {
        // The queue keys by string; the section's own id type goes to the endpoint.
        const itemId = items.value.find((entry) => String(entry.item_id) === key)?.item_id ?? key;
        const { ok, message } = await cart.updateItemQty(itemId, qty, props.updateUrl);
        if (!ok) {
            void customerData.reload([CART_SECTION]);
            void notify(message ?? props.labels.updateFailed ?? i18n.$t("Could not update your bag"), NotificationTone.Warning);
        }
    },
    settle: async () => {},
});

function setQty(item: CartItem, qty: number | string): void {
    const next = Math.max(1, Math.trunc(Number(qty) || 0));
    if (next === Number(item.qty)) {
        return;
    }
    const delta = ux.summaryCountsQty ? next - Number(item.qty) : 0;
    bump(item.item_id);
    if (ux.optimistic) {
        project(
            items.value.map((entry) =>
                entry.item_id === item.item_id ? { ...entry, qty: next } : entry,
            ),
            delta,
        );
    }
    qtyQueue.setQty(String(item.item_id), next);
}

function onQtyInput(item: CartItem, event: Event): void {
    setQty(item, (event.target as HTMLInputElement).value);
}

function remove(item: CartItem): void {
    void run(
        item,
        () =>
            project(
                items.value.filter((entry) => entry.item_id !== item.item_id),
                -unitsOf(item),
            ),
        () => cart.removeItem(item.item_id, props.removeUrl),
    );
}

const quantitiesBeforeAdd: Array<Map<string, number>> = [];
let addedTimer: ReturnType<typeof setTimeout> | null = null;
let liveTimer: ReturnType<typeof setTimeout> | null = null;

function quantitiesByItem(): Map<string, number> {
    return new Map(items.value.map((item) => [String(item.item_id), Number(item.qty) || 0]));
}

function markGrown(before: Map<string, number>): void {
    const grown = items.value
        .filter((item) => (Number(item.qty) || 0) > (before.get(String(item.item_id)) ?? 0))
        .map((item) => String(item.item_id));
    if (grown.length === 0) {
        return;
    }
    added.value = new Set(grown);
    if (addedTimer) {
        clearTimeout(addedTimer);
    }
    addedTimer = setTimeout(() => {
        added.value = new Set();
        addedTimer = null;
    }, ADDED_HIGHLIGHT_MS);
}

async function announceAdded(): Promise<void> {
    liveMessage.value = "";
    await nextTick();
    liveMessage.value = props.labels.added ?? i18n.$t("Added to your bag");
    if (liveTimer) {
        clearTimeout(liveTimer);
    }
    liveTimer = setTimeout(() => {
        liveMessage.value = "";
        liveTimer = null;
    }, LIVE_MESSAGE_MS);
}

const onAddBefore = (event: CartEvent): void => {
    if (event.cancelled) {
        return;
    }
    quantitiesBeforeAdd.push(quantitiesByItem());
    if (quantitiesBeforeAdd.length > MAX_PENDING_ADDS) {
        quantitiesBeforeAdd.shift();
    }
};

const bagPageIsShowing = (): boolean => document.querySelector(CART_PAGE_ROOT) !== null;

const onAddAfter = (event: CartEvent): void => {
    const before = quantitiesBeforeAdd.shift() ?? new Map<string, number>();
    if (!props.enabled || !event.result?.ok || bagPageIsShowing()) {
        return;
    }
    open.value = true;
    event.result.announced = true;
    markGrown(before);
    void announceAdded();
};

// Bind every header trigger: wire dialog semantics and open the drawer instead of
// navigating. Kept on the document so the island can mount anywhere.
const triggers: Element[] = [];
const unobserve: Array<() => void> = [];
const onTriggerClick = (event: Event): void => {
    if (!props.enabled) {
        return;
    }
    event.preventDefault();
    open.value = true;
};

onMounted(() => {
    unobserve.push(
        events.observe(ADD_BEFORE, onAddBefore, { name: "minicart", sortOrder: 1000 }),
    );
    unobserve.push(events.observe(ADD_AFTER, onAddAfter, { name: "minicart" }));
    const bound = props.enabled ? document.querySelectorAll("[data-minicart-trigger]") : [];
    bound.forEach((trigger) => {
        trigger.setAttribute("aria-haspopup", "dialog");
        trigger.setAttribute("aria-controls", drawerId);
        trigger.setAttribute("aria-expanded", "false");
        trigger.addEventListener("click", onTriggerClick);
        triggers.push(trigger);
    });
});

onBeforeUnmount(() => {
    triggers.forEach((trigger) => trigger.removeEventListener("click", onTriggerClick));
    unobserve.forEach((off) => off());
    if (addedTimer) {
        clearTimeout(addedTimer);
    }
    if (liveTimer) {
        clearTimeout(liveTimer);
    }
});

watch(open, (isOpen) => {
    triggers.forEach((trigger) => trigger.setAttribute("aria-expanded", isOpen ? "true" : "false"));
});
</script>

<template>
    <p class="sr-only" role="status" aria-live="polite" data-minicart-live>{{ liveMessage }}</p>
    <Drawer :id="drawerId" :open="open" side="right" :label="labels.title" @close="open = false">
        <header class="flex items-center justify-between border-b border-ash-200 px-5 py-4">
            <h2 class="font-display text-xl tracking-mono text-ink">
                {{ labels.title }}
                <span v-if="count > 0" class="ml-1 font-mono text-sm text-ink-soft">({{ count }})</span>
            </h2>
            <button
                type="button"
                class="inline-flex h-9 w-9 items-center justify-center text-ink-soft transition-colors hover:text-ink"
                :aria-label="labels.close"
                @click="open = false"
            >
                <Icon name="x-mark" set="outline" class="h-5 w-5" />
            </button>
        </header>

        <p class="sr-only" role="status" aria-live="polite">{{ itemsSummary }}</p>

        <Transition name="minicart-panel" mode="out-in">
            <div v-if="isEmpty" key="empty" class="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
                <p class="font-display text-lg text-ink">{{ labels.empty }}</p>
                <p class="max-w-[24ch] text-sm text-ink-soft">{{ labels.emptyHint }}</p>
            </div>

            <div v-else key="filled" class="flex min-h-0 flex-1 flex-col">
                <TransitionGroup tag="ul" name="minicart-item" class="minicart-list flex-1 divide-y divide-ash-200 overflow-y-auto">
                    <li
                        v-for="item in items"
                        :key="item.item_id"
                        class="minicart-item grid grid-cols-[4.5rem_1fr] gap-4 px-5 py-5"
                        :class="{ 'is-added': isAdded(item) }"
                    >
                        <a :href="item.product_url" class="minicart-thumb">
                            <img
                                v-if="item.product_image && item.product_image.src"
                                :src="item.product_image.src"
                                :alt="item.product_image.alt || item.product_name"
                                class="h-full w-full object-contain"
                                loading="lazy"
                                width="72"
                                height="90"
                            />
                        </a>

                        <div class="flex min-w-0 flex-col gap-1.5">
                            <div class="flex items-start gap-3">
                                <a
                                    :href="item.product_url"
                                    class="line-clamp-2 min-w-0 flex-1 text-sm leading-snug font-medium text-ink transition-colors hover:text-accent"
                                >
                                    {{ item.product_name }}
                                </a>
                                <button
                                    type="button"
                                    class="minicart-remove shrink-0 disabled:opacity-40"
                                    :aria-label="`${labels.remove} — ${item.product_name}`"
                                    :disabled="isPending(item)"
                                    @click="remove(item)"
                                >
                                    <Icon name="trash" set="outline" class="h-4 w-4" />
                                </button>
                            </div>

                            <ul v-if="item.options && item.options.length" class="minicart-options">
                                <li v-for="option in item.options" :key="option.label">
                                    {{ option.label }}: <span class="text-ink-soft">{{ optionText(option.value) }}</span>
                                </li>
                            </ul>
                            <a
                                v-if="item.configure_url && item.options && item.options.length"
                                :href="item.configure_url"
                                class="link w-fit text-xs text-ink-soft"
                                data-minicart-edit
                            >
                                {{ labels.edit ?? i18n.$t("Edit") }}
                            </a>

                            <div class="mt-1.5 flex items-end justify-between gap-3">
                                <div
                                    class="minicart-qty field-stepper field-stepper--compact"
                                    :class="{ 'is-bumped': bumped === item.item_id }"
                                >
                                    <button
                                        type="button"
                                        class="field-stepper__button"
                                        :aria-label="labels.decrease"
                                        :disabled="Number(item.qty) <= 1"
                                        @click="setQty(item, Number(item.qty) - 1)"
                                    >
                                        <Icon name="minus" set="outline" class="h-3.5 w-3.5" />
                                    </button>
                                    <input
                                        type="number"
                                        min="1"
                                        inputmode="numeric"
                                        class="field-stepper__input"
                                        :value="item.qty"
                                        :aria-label="`${labels.quantity} — ${item.product_name}`"
                                        @change="onQtyInput(item, $event)"
                                    />
                                    <button
                                        type="button"
                                        class="field-stepper__button"
                                        :aria-label="labels.increase"
                                        @click="setQty(item, Number(item.qty) + 1)"
                                    >
                                        <Icon name="plus" set="outline" class="h-3.5 w-3.5" />
                                    </button>
                                </div>

                                <span
                                    class="minicart-value minicart-line-price font-mono text-sm text-ink"
                                    :class="{ 'is-syncing': isPending(item) }"
                                    v-html-safe="item.product_price"
                                ></span>
                            </div>
                        </div>
                    </li>
                </TransitionGroup>

                <a
                    v-if="hiddenLines > 0"
                    :href="cartUrl"
                    class="border-t border-ash-200 px-5 py-3 text-center font-mono text-xs uppercase tracking-mono text-ink-soft transition-colors hover:text-ink"
                    data-minicart-more
                >
                    {{ shownOfTotal }}
                </a>

                <footer class="border-t border-ash-200 px-5 py-4">
                    <div class="flex items-center justify-between pb-4 font-mono text-sm uppercase tracking-mono text-ink">
                        <span>{{ labels.subtotal }}</span>
                        <span
                            class="minicart-value px-1"
                            :class="{ 'is-syncing': syncing, 'is-flashing': subtotalFlashing }"
                            v-html-safe="subtotal"
                        ></span>
                    </div>
                    <div class="flex flex-col gap-2">
                        <a
                            :href="checkoutHref"
                            class="btn btn--solid"
                        >
                            {{ labels.checkout }}
                        </a>
                        <a
                            :href="cartUrl"
                            class="btn btn--outline"
                        >
                            {{ labels.viewBag }}
                        </a>
                    </div>
                    <ul v-if="footer.length" class="mt-4 flex flex-col gap-1 text-center text-xs text-ink-soft" data-minicart-footer>
                        <li v-for="item in footer" :key="item.id" :data-minicart-footer-item="item.id">
                            <a v-if="item.url" :href="item.url" class="underline underline-offset-2 hover:text-ink">{{ item.label }}</a>
                            <template v-else>{{ item.label }}</template>
                        </li>
                    </ul>
                </footer>
            </div>
        </Transition>
    </Drawer>
</template>
