<!--
 This file is part of the MageObsidian - InventoryInStorePickup project.

 SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { computed, onBeforeUnmount, ref, useId, watch } from "vue";
import { map, text } from "MageObsidian_ModernFrontend::js/payload";
import type { CarrierDestination, ShippingMethod } from "MageObsidian_Checkout::js/useCheckout";
import type { AddressData } from "MageObsidian_Storefront::js/address";
import { mountPinMap, type MapPin, type PinMapController } from "MageObsidian_Storefront::js/map";
import {
    destinationFor,
    findPickupLocations,
    PickupRequestError,
    type PickupLocation,
    type PickupSettings,
} from "MageObsidian_InventoryInStorePickup::js/pickup-locations";
import {
    clearSelection,
    loadSelection,
    saveSelection,
} from "MageObsidian_InventoryInStorePickup::js/pickup-selection";

const paymentLabels = map(text(null));

const props = defineProps<{
    code: string;
    methods: ShippingMethod[];
    selected: boolean;
    config: Record<string, unknown>;
    address: AddressData;
    skus: string[];
}>();

const emit = defineEmits<{
    (event: "select", method: ShippingMethod): void;
    (event: "deselect"): void;
    (event: "destination", destination: CarrierDestination | null): void;
}>();

const settings = computed(() => props.config as unknown as PickupSettings);
const labels = computed(() => paymentLabels(props.config.labels));
const label = (key: string, fallback: string): string => labels.value[key] ?? fallback;

const groupName = `delivery-${useId()}`;
const locationGroup = `pickup-location-${useId()}`;
const searchId = `pickup-search-${useId()}`;
const query = ref("");
const found = ref<PickupLocation[]>([]);
const chosen = ref("");
const chosenLocation = ref<PickupLocation | null>(null);
const loading = ref(false);
const failed = ref(false);
const failure = ref("");
const searched = ref(false);
const mapRoot = ref<HTMLElement | null>(null);

const cartKey = computed(() => (typeof props.config.cartKey === "string" ? props.config.cartKey : ""));

const locations = computed<PickupLocation[]>(() => {
    const held = chosenLocation.value;
    if (held === null || found.value.some((location) => location.pickup_location_code === held.pickup_location_code)) {
        return found.value;
    }
    return [held, ...found.value];
});

const pins = computed<MapPin[]>(() =>
    locations.value.map((location) => ({
        id: location.pickup_location_code,
        latitude: Number(location.latitude ?? Number.NaN),
        longitude: Number(location.longitude ?? Number.NaN),
        label: location.name,
    })),
);

const mappable = computed(() => pins.value.some((pin) => Number.isFinite(pin.latitude) && Number.isFinite(pin.longitude)));

async function search(): Promise<void> {
    loading.value = true;
    failed.value = false;
    failure.value = "";
    try {
        found.value = await findPickupLocations(
            settings.value,
            query.value,
            props.address.countryId,
            props.skus,
        );
    } catch (error) {
        found.value = [];
        failed.value = true;
        failure.value = error instanceof PickupRequestError && error.remote ? error.message : "";
    } finally {
        loading.value = false;
        searched.value = true;
    }
}

function chooseDelivery(pickup: boolean): void {
    if (pickup) {
        emit("select", props.methods[0]);
        return;
    }
    chosen.value = "";
    chosenLocation.value = null;
    clearSelection(cartKey.value);
    emit("deselect");
}

function choose(location: PickupLocation): void {
    chosen.value = location.pickup_location_code;
    chosenLocation.value = location;
    if (cartKey.value !== "") {
        restoredKey = cartKey.value;
    }
    saveSelection(cartKey.value, location);
    emit("destination", destinationFor(props.code, location));
}

function chooseFromMap(code: string): void {
    const location = locations.value.find((entry) => entry.pickup_location_code === code);
    if (location !== undefined && chosen.value !== code) {
        choose(location);
    }
}

let restoredKey = "";

function restore(key: string): void {
    if (key === "" || key === restoredKey || props.methods.length === 0) {
        return;
    }
    restoredKey = key;
    const stored = loadSelection(key);
    if (stored === null) {
        return;
    }
    chosen.value = stored.pickup_location_code;
    chosenLocation.value = stored;
    emit("select", props.methods[0]);
    emit("destination", destinationFor(props.code, stored));
}

watch(
    [cartKey, () => props.methods.length],
    ([key]) => {
        restore(key);
    },
    { immediate: true },
);

let controller: PinMapController | null = null;
let mountedRoot: HTMLElement | null = null;

function dropMap(): void {
    controller?.destroy();
    controller = null;
    mountedRoot = null;
}

watch(
    [mapRoot, pins],
    ([root, next]) => {
        if (root === null) {
            dropMap();
            return;
        }
        if (controller !== null && mountedRoot !== root) {
            dropMap();
        }
        if (controller === null) {
            controller = mountPinMap(root, next, { title: label("map", i18n.$t("Map of pickup locations")), onSelect: chooseFromMap });
            mountedRoot = root;
        } else {
            controller.update(next);
        }
        controller.select(chosen.value === "" ? null : chosen.value);
    },
    { flush: "post", immediate: true },
);

watch(chosen, (code) => controller?.select(code === "" ? null : code));

onBeforeUnmount(dropMap);

watch(
    () => props.selected,
    (selected, wasSelected) => {
        if (!selected) {
            if (wasSelected === true) {
                chosen.value = "";
                chosenLocation.value = null;
            }
            return;
        }
        if (!searched.value) {
            query.value = props.address.postcode ?? "";
            void search();
        }
    },
    { immediate: true },
);

const addressLine = (location: PickupLocation): string =>
    [location.street, location.city, location.postcode].filter((part) => (part ?? "") !== "").join(", ");
</script>

<template>
    <div class="flex flex-col gap-4" data-in-store-pickup>
        <div role="radiogroup" class="flex flex-col gap-3" :aria-label="label('delivery', i18n.$t('Delivery method'))">
            <label class="field-radio-card field-radio" data-delivery-method="ship">
                <input
                    type="radio"
                    class="field-radio__input"
                    :name="groupName"
                    value="ship"
                    :checked="!selected"
                    @change="chooseDelivery(false)"
                >
                <span class="field-radio__label">{{ label("ship", i18n.$t("Ship to my address")) }}</span>
            </label>
            <label class="field-radio-card field-radio" data-delivery-method="pickup">
                <input
                    type="radio"
                    class="field-radio__input"
                    :name="groupName"
                    value="pickup"
                    :checked="selected"
                    @change="chooseDelivery(true)"
                >
                <span class="field-radio__label">{{ label("pickup", i18n.$t("Pick up in store")) }}</span>
            </label>
        </div>

        <div v-if="selected" class="flex flex-col gap-4">
            <div class="field" data-pickup-search>
                <label class="field__label" :for="searchId">{{ label("search", i18n.$t("Postal code or city")) }}</label>
                <div class="flex gap-3">
                    <input
                        :id="searchId"
                        v-model="query"
                        type="search"
                        class="field__control"
                        @keydown.enter.prevent="search"
                    >
                    <button
                        type="button"
                        class="btn btn--outline btn--sm"
                        data-pickup-find
                        :disabled="loading"
                        @click="search"
                    >
                        <span class="btn__label">{{ label("find", i18n.$t("Find pickup locations")) }}</span>
                    </button>
                </div>
            </div>

            <div aria-live="polite" data-pickup-status>
                <p v-if="loading" class="text-sm text-ink-soft">{{ label("loading", i18n.$t("Looking for pickup locations…")) }}</p>
                <p v-else-if="failed" role="alert" class="text-sm text-sale">
                    {{ label("failed", i18n.$t("We could not load the pickup locations. Try again.")) }}
                    <span v-if="failure !== ''" data-pickup-error class="block">{{ failure }}</span>
                </p>
                <p v-else-if="searched && locations.length === 0" class="text-sm text-ink-soft">
                    {{ label("none", i18n.$t("No pickup locations found for that search.")) }}
                </p>
            </div>

            <div v-if="mappable && !loading" ref="mapRoot" class="aspect-video w-full text-ink" data-pickup-map></div>

            <div
                v-if="locations.length > 0 && !loading"
                role="radiogroup"
                class="flex flex-col gap-3"
                :aria-label="label('locations', i18n.$t('Pickup locations'))"
            >
                <label
                    v-for="location in locations"
                    :key="location.pickup_location_code"
                    class="field-radio-card field-radio flex-col items-start"
                    :data-pickup-location="location.pickup_location_code"
                >
                    <span class="flex items-center gap-3">
                        <input
                            type="radio"
                            class="field-radio__input"
                            :name="locationGroup"
                            :value="location.pickup_location_code"
                            :checked="chosen === location.pickup_location_code"
                            @change="choose(location)"
                        >
                        <span class="field-radio__label">{{ location.name }}</span>
                    </span>
                    <span class="text-sm text-ink-soft">{{ addressLine(location) }}</span>
                </label>
            </div>
        </div>
    </div>
</template>
