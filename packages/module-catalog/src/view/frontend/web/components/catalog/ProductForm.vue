<!--
 This file is part of the MageObsidian - Catalog project.

 SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup>
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { ref, computed, watch, onMounted } from "vue";
import events from "MageObsidian_ModernFrontend::js/events";
import { notify, NotificationTone } from "MageObsidian_Storefront::js/notifications";
import { CatalogEvent } from "MageObsidian_Catalog::js/catalog-events";
import { getFormKey, useCart } from "MageObsidian_Storefront::js/useCart";
import { createProductOptions } from "MageObsidian_Catalog::js/product-options";
import { formatCurrency } from "MageObsidian_Storefront::js/currency";

// Configurable buy box. Parses core's getJsonConfig / getJsonSwatchConfig and
// owns the selection flow. Stock truth stays server-side — we only grey out
// combinations that have no variant at all; an unbuyable one fails with a toast.
const props = defineProps({
    config: { type: String, required: true },
    swatches: { type: String, default: "{}" },
    productId: { type: [Number, String], required: true },
    action: { type: String, required: true },
    uenc: { type: String, default: "" },
    initialPrice: { type: String, default: "" },
    initialPriceAmount: { type: [Number, String], default: null },
    initialPriceExcl: { type: String, default: "" },
    initialPriceAmountExcl: { type: [Number, String], default: null },
    priceDisplay: { type: String, default: "excl" },
    // Saved super-attribute selection (attributeId -> optionId) + qty when the
    // PDP is opened to reconfigure a cart item; empty on a normal product view.
    preconfigured: { type: [Object, Array], default: () => ({}) },
    initialQty: { type: [Number, String], default: 1 },
    qtyMin: { type: [Number, String], default: 1 },
    qtyStep: { type: [Number, String], default: 1 },
    variantFpt: { type: String, default: "{}" },
    variantVideos: { type: String, default: "{}" },
    variantStock: { type: String, default: "{}" },
    initialStock: { type: String, default: "{}" },
    labels: { type: Object, default: () => ({}) },
});


function parse(json, fallback) {
    try {
        return JSON.parse(json) ?? fallback;
    } catch {
        return fallback;
    }
}

const config = parse(props.config, {});
const swatches = parse(props.swatches, {});
const variantVideos = parse(props.variantVideos, {});
const variantStock = parse(props.variantStock, {});
const initialStock = parse(props.initialStock, {});
const fpt = parse(props.variantFpt, {});
const fptDisplay = fpt.display ?? {};
const valid = config && config.attributes && Object.keys(config.attributes).length > 0;

const attributes = valid
    ? Object.values(config.attributes).sort((a, b) => Number(a.position) - Number(b.position))
    : [];

const preselected =
    props.preconfigured && typeof props.preconfigured === "object" ? { ...props.preconfigured } : {};
const selected = ref(preselected);
const qty = ref(Number(props.initialQty) > 0 ? Number(props.initialQty) : 1);
const adding = ref(false);
const formEl = ref(null);

const cart = useCart();

// Custom options live as server-rendered fields (native names) next to the
// island so the no-JS POST still carries them; here we read that same DOM to add
// their price delta live, validate required ones, and append them (incl. file
// uploads) to the add-to-cart body. Reuses the shared product-options logic.
const optionsDelta = ref(0);
let productOptions = null;

function buyFormFields() {
    const fields = [
        ["form_key", typeof getFormKey === "function" ? getFormKey() : ""],
        ["product", String(props.productId)],
        ["qty", String(qty.value)],
    ];
    if (variantId.value) {
        fields.push(["selected_configurable_option", String(variantId.value)]);
    }
    attributes.forEach((attr) => {
        if (selected.value[attr.id] != null) {
            fields.push([`super_attribute[${attr.id}]`, String(selected.value[attr.id])]);
        }
    });
    return fields;
}

function syncBuyFormFields() {
    const form = formEl.value;
    if (!form) {
        return;
    }
    form.querySelectorAll("input[data-buy-field]").forEach((input) => input.remove());
    buyFormFields().forEach(([name, value]) => {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = name;
        input.value = value;
        input.setAttribute("data-buy-field", "");
        form.appendChild(input);
    });
}

onMounted(() => {
    syncBuyFormFields();
    watch([selected, qty, variantId], syncBuyFormFields, { deep: true });
});

onMounted(() => {
    const root = document.querySelector("[data-pdp] [data-product-options]");
    if (!root) {
        return;
    }
    productOptions = createProductOptions(root);
    const sync = () => {
        optionsDelta.value = productOptions.delta();
    };
    productOptions.onChange(sync);
    sync();
});

function optionsFromAddress() {
    const chosen = {};
    new URLSearchParams(window.location.hash.slice(1)).forEach((optionId, code) => {
        const attr = attributes.find((candidate) => candidate.code === code);
        if (attr && attr.options.some((option) => String(option.id) === optionId)) {
            chosen[attr.id] = optionId;
        }
    });
    return chosen;
}

onMounted(() => {
    const fromAddress = optionsFromAddress();
    Object.entries(fromAddress).forEach(([attrId, optionId]) => select(attrId, optionId));
});

/** Variant ids (keys of the index) compatible with a (partial) selection. */
function matchingVariants(selection) {
    return Object.keys(config.index ?? {}).filter((id) =>
        Object.entries(selection).every(
            ([attrId, optionId]) => optionId == null || String(config.index[id][attrId]) === String(optionId),
        ),
    );
}

/** Whether choosing this option still leaves at least one possible variant. */
function isAvailable(attrId, optionId) {
    return matchingVariants({ ...selected.value, [attrId]: optionId }).length > 0;
}

const allSelected = computed(() => attributes.every((attr) => selected.value[attr.id] != null));

const variantId = computed(() => {
    if (!allSelected.value) {
        return null;
    }
    const matches = matchingVariants(selected.value);
    return matches.length ? matches[0] : null;
});

const formatAmount = (amount) => formatCurrency(config.currencyFormat, amount);

const fptInfo = computed(() => (variantId.value ? (fpt.variants?.[variantId.value] ?? null) : null));
const fptExcluded = computed(() => (fptDisplay.total && fptInfo.value ? Number(fptInfo.value.total) : 0));

const price = computed(() => {
    const prices = variantId.value && config.optionPrices?.[variantId.value];
    // No variant chosen and no option delta: keep the server-formatted initial
    // string (avoids depending on a numeric base we may not have).
    if (!prices && optionsDelta.value === 0) {
        return props.initialPrice;
    }
    const base = prices ? Number(prices.finalPrice.amount) : Number(props.initialPriceAmount ?? 0);
    return formatAmount(base + optionsDelta.value - fptExcluded.value);
});

const stockMessage = computed(() => {
    const stock = variantId.value ? variantStock?.[variantId.value] : initialStock;
    if (!stock || typeof stock.inStock !== "boolean") {
        return null;
    }
    if (!stock.inStock) {
        return { state: "out", text: props.labels.outOfStock ?? i18n.$t("Out of stock") };
    }
    if (stock.left != null) {
        return { state: "low", text: (props.labels.onlyLeft ?? i18n.$t("Only %1 left")).replace("%1", String(stock.left)) };
    }
    return { state: "in", text: props.labels.inStock ?? i18n.$t("In stock") };
});

const fptLines = computed(() => {
    if (!fptDisplay.lines || !fptInfo.value) {
        return [];
    }
    return fptInfo.value.lines.map((line) => ({
        key: line.code,
        text: `${line.label}: ${formatAmount(Number(line.amount))}`,
    }));
});

const fptFinal = computed(() => {
    const prices = variantId.value && config.optionPrices?.[variantId.value];
    if (!fptExcluded.value || !prices) {
        return null;
    }
    return formatAmount(Number(prices.finalPrice.amount) + optionsDelta.value);
});

const showsBothPrices = computed(
    () => props.priceDisplay === "both" && (props.initialPriceExcl !== "" || props.initialPriceAmountExcl !== null),
);

const priceExcl = computed(() => {
    const prices = variantId.value && config.optionPrices?.[variantId.value];
    if (!prices && optionsDelta.value === 0) {
        return props.initialPriceExcl;
    }
    const base = prices?.basePrice ? Number(prices.basePrice.amount) : Number(props.initialPriceAmountExcl ?? 0);
    return formatAmount(base + optionsDelta.value);
});

const tierLines = computed(() => {
    const tiers = variantId.value ? config.optionPrices?.[variantId.value]?.tierPrices : null;
    if (!Array.isArray(tiers)) {
        return [];
    }
    const pattern = props.labels.tierPrice ?? i18n.$t("Buy %1 for %2 each and save %3%");
    return tiers.map((tier, index) => ({
        key: index,
        text: pattern
            .replace("%1", String(tier.qty))
            .replace("%2", formatAmount(Number(tier.price)))
            .replace("%3", String(tier.percentage)),
    }));
});

const oldPrice = computed(() => {
    const prices = variantId.value && config.optionPrices?.[variantId.value];
    if (prices && prices.oldPrice && Number(prices.oldPrice.amount) > Number(prices.finalPrice.amount)) {
        return formatAmount(Number(prices.oldPrice.amount) + optionsDelta.value);
    }
    return null;
});

function videoOf(variant, image) {
    if (image.type !== "video" || !image.videoUrl) {
        return null;
    }
    const resolved = variantVideos?.[variant]?.[image.videoUrl];
    if (!resolved || !resolved.embed) {
        return null;
    }
    return { embed: resolved.embed, title: resolved.title || image.caption || "", provider: resolved.provider || "" };
}

// Fires with null when the selection stops resolving, which is a state of its own.
watch(variantId, (id) => {
    void events.dispatch(CatalogEvent.ProductVariantChange, { productId: id ? Number(id) : null });
});

// Drive the gallery when a full variant resolves: rebuild the whole thumbnail
// strip from the variant's media and swap the hero. When the selection no longer
// resolves to a variant, tell the gallery to restore the base product.
watch(variantId, (id) => {
    if (!id) {
        void events.dispatch(CatalogEvent.ProductGalleryChange, { reset: true });
        return;
    }
    const images = (config.images?.[id] ?? []).filter((image) => image && (image.full || image.img));
    if (!images.length) {
        return;
    }
    const tiles = images.map((image) => {
        const tile = {
            large: image.full || image.img,
            thumb: image.thumb || image.img || image.full,
            label: image.caption || "",
        };
        const video = videoOf(id, image);
        return video ? { ...tile, video } : tile;
    });
    const main = images.find((image) => image.isMain) ?? images[0];
    void events.dispatch(CatalogEvent.ProductGalleryChange, {
        large: main.full || main.img,
        label: main.caption || "",
        tiles,
    });
});

const KIND_BY_TYPE = { 1: "color", 2: "image" };

function kindOfValue(value) {
    if (value.startsWith("#")) {
        return "color";
    }
    return value.includes("/") ? "image" : "text";
}

function swatchOf(attrId, optionId) {
    const swatch = swatches?.[attrId]?.[optionId];
    const value = swatch && swatch.value ? String(swatch.value) : "";
    const type = swatch && swatch.type !== undefined && swatch.type !== null && swatch.type !== "" ? Number(swatch.type) : null;
    const kind = type === null || Number.isNaN(type) ? kindOfValue(value) : (KIND_BY_TYPE[type] ?? "text");
    return kind === "text" || value === "" ? { kind: "text" } : { kind, value };
}

function labelFor(attr) {
    return (props.labels.chooseFor ?? i18n.$t("Choose %1")).replace("%1", attr.label);
}

function select(attrId, optionId) {
    if (!isAvailable(attrId, optionId)) {
        return;
    }
    selected.value = { ...selected.value, [attrId]: optionId };
}

function onKeydown(event, attr, index) {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (step === 0) {
        return;
    }
    event.preventDefault();
    const options = attr.options;
    const next = options[(index + step + options.length) % options.length];
    select(attr.id, next.id);
    const group = event.currentTarget.closest("[role=radiogroup]");
    group?.querySelector(`[data-option-id="${next.id}"]`)?.focus();
}

function announce(message, tone) {
    if (message) {
        void notify(message, tone);
    }
}

async function add() {
    if (!allSelected.value || !variantId.value) {
        announce(props.labels.selectOptions, NotificationTone.Error);
        return;
    }
    if (productOptions && !productOptions.validate()) {
        return;
    }
    adding.value = true;
    // Build the multipart body ourselves so it can carry super_attribute AND the
    // custom-option fields (including file uploads), then let the base post it.
    const body = new FormData();
    body.set("product", String(props.productId));
    body.set("qty", String(qty.value));
    if (props.uenc) {
        body.set("uenc", props.uenc);
    }
    attributes.forEach((attr) => {
        body.set(`super_attribute[${attr.id}]`, String(selected.value[attr.id]));
    });
    productOptions?.appendTo(body);
    const { ok, message, announced } = await cart.addRaw(props.action, body);
    if (!announced) {
        announce(
            message ?? (ok ? props.labels.added : props.labels.failed),
            ok ? NotificationTone.Success : NotificationTone.Error,
        );
    }
    adding.value = false;
}
</script>

<template>
    <form
        v-if="valid"
        class="pdp__configurable"
        ref="formEl"
        data-buy-form
        :data-product-id="props.productId"
        method="post"
        :action="props.action"
        novalidate
        @submit.prevent="add"
    >
        <div class="pdp__price mb-6 flex items-baseline gap-3" aria-live="polite">
            <span v-if="showsBothPrices" class="flex flex-col gap-1">
                <span data-price-basis="incl" class="flex items-baseline gap-2">
                    <span class="font-mono text-xs text-ink-soft">{{ props.labels.inclTax ?? i18n.$t("Incl. Tax") }}</span>
                    <span class="price pdp__price-final font-mono text-2xl" :class="oldPrice ? 'text-sale' : 'text-ink'">{{ price }}</span>
                </span>
                <span data-price-basis="excl" class="flex items-baseline gap-2">
                    <span class="font-mono text-xs text-ink-soft">{{ props.labels.exclTax ?? i18n.$t("Excl. Tax") }}</span>
                    <span class="price font-mono text-base text-ink-soft">{{ priceExcl }}</span>
                </span>
            </span>
            <span v-else class="pdp__price-final font-mono text-2xl" :class="oldPrice ? 'text-sale' : 'text-ink'">{{ price }}</span>
            <span v-if="oldPrice" class="pdp__price-regular font-mono text-base text-ink-soft line-through">{{ oldPrice }}</span>
        </div>

        <p
            v-if="stockMessage"
            class="pdp__variant-stock mb-4 font-mono text-xs text-ink-soft"
            :data-stock-state="stockMessage.state"
            data-variant-stock
            aria-live="polite"
        >
            {{ stockMessage.text }}
        </p>

        <fieldset
            v-for="attr in attributes"
            :key="attr.id"
            class="pdp__swatch-group mb-6 border-0 p-0"
        >
            <legend class="field__label">
                {{ attr.label }}
            </legend>
            <div
                class="mt-3 flex flex-wrap gap-2"
                role="radiogroup"
                :aria-label="labelFor(attr)"
            >
                <button
                    v-for="(option, index) in attr.options"
                    :key="option.id"
                    type="button"
                    role="radio"
                    :data-option-id="option.id"
                    :aria-checked="selected[attr.id] === option.id"
                    :aria-label="option.label"
                    :disabled="!isAvailable(attr.id, option.id)"
                    :tabindex="selected[attr.id] === option.id || (!selected[attr.id] && index === 0) ? 0 : -1"
                    class="pdp__swatch"
                    :class="{
                        'pdp__swatch--selected': selected[attr.id] === option.id,
                        'pdp__swatch--unavailable': !isAvailable(attr.id, option.id),
                        'pdp__swatch--text': swatchOf(attr.id, option.id).kind === 'text',
                    }"
                    @click="select(attr.id, option.id)"
                    @keydown="onKeydown($event, attr, index)"
                >
                    <span
                        v-if="swatchOf(attr.id, option.id).kind === 'color'"
                        :class="['pdp__swatch-chip', `pdp__swatch-chip--${option.id}`]"
                        aria-hidden="true"
                    ></span>
                    <span
                        v-else-if="swatchOf(attr.id, option.id).kind === 'image'"
                        :class="['pdp__swatch-chip', `pdp__swatch-chip--${option.id}`]"
                        aria-hidden="true"
                    ></span>
                    <span v-else>{{ option.label }}</span>
                </button>
            </div>
        </fieldset>

        <div class="pdp__buy-row flex flex-wrap items-end gap-4">
            <div class="pdp__qty">
                <label for="pdp-cfg-qty" class="field__label block">
                    {{ props.labels.qty ?? i18n.$t("Qty") }}
                </label>
                <input
                    id="pdp-cfg-qty"
                    v-model.number="qty"
                    type="number"
                    inputmode="numeric"
                    :min="props.qtyMin"
                    :step="props.qtyStep"
                    class="field__control field-qty mt-2"
                >
            </div>
            <button
                type="submit"
                :disabled="adding"
                :aria-disabled="!allSelected"
                :aria-busy="adding ? 'true' : 'false'"
                class="btn btn--solid btn--lg flex-1"
                :class="{ 'is-loading': adding }"
            >
                <span class="btn__label">
                    {{ allSelected ? (props.labels.addToCart ?? i18n.$t("Add to Cart")) : (props.labels.selectOptions ?? i18n.$t("Select options")) }}
                </span>
                <span v-if="adding" class="btn__spinner"></span>
            </button>
        </div>

        <ul v-if="tierLines.length" class="prices-tier items mt-4">
            <li v-for="line in tierLines" :key="line.key" class="item">{{ line.text }}</li>
        </ul>

        <ul v-if="fptLines.length" class="pdp__fpt mt-4" data-fpt-lines>
            <li v-for="line in fptLines" :key="line.key" class="pdp__fpt-line font-mono text-xs text-ink-soft">{{ line.text }}</li>
        </ul>
        <p v-if="fptFinal" class="pdp__fpt-final mt-2 font-mono text-sm text-ink" data-fpt-final>
            {{ props.labels.fptFinal ?? i18n.$t("Final Price") }}: {{ fptFinal }}
        </p>
    </form>
</template>
