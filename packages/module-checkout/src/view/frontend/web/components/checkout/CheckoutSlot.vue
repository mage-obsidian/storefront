<!--
 This file is part of the MageObsidian - Checkout project.

 SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { computed } from "vue";
import { checkoutSlotComponents } from "MageObsidian_Checkout::js/checkout-slots";
import SlotBoundary from "MageObsidian_Checkout::checkout/SlotBoundary";

const props = defineProps<{ name: string }>();

const emit = defineEmits<{ (event: "failed", name: string, error: unknown): void }>();

const entries = computed(() => checkoutSlotComponents(props.name));
</script>

<template>
    <div :data-checkout-slot="name">
        <SlotBoundary
            v-for="(entry, index) in entries"
            :key="index"
            :name="name"
            @failed="(slotName, error) => emit('failed', slotName, error)"
        >
            <component :is="entry" />
        </SlotBoundary>
        <SlotBoundary v-if="$slots.default" :name="name" @failed="(slotName, error) => emit('failed', slotName, error)">
            <slot />
        </SlotBoundary>
    </div>
</template>
