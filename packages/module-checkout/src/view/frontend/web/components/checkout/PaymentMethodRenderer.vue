<!--
 This file is part of the MageObsidian - Checkout project.

 SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { defineAsyncComponent, markRaw, onErrorCaptured, ref } from "vue";
import { rendererSource } from "MageObsidian_Checkout::js/renderer-source";

const props = defineProps<{
    code: string;
    title: string;
    component: string;
    selected: boolean;
    config: Record<string, unknown>;
    customerData: Record<string, unknown>;
}>();

const emit = defineEmits<{
    (event: "select"): void;
    (event: "failed", code: string): void;
    (event: "state", patch: Record<string, unknown>): void;
}>();

const broken = ref(false);

const source = rendererSource(props.component, import.meta.url);

const renderer = markRaw(
    defineAsyncComponent(() =>
        source === null
            ? Promise.reject(new Error(`Refusing a renderer outside the static base: ${props.component}`))
            : import(/* @vite-ignore */ source),
    ),
);

onErrorCaptured(() => {
    broken.value = true;
    emit("failed", props.code);
    return false;
});
</script>

<template>
    <component
        :is="renderer"
        v-if="!broken"
        :code="code"
        :title="title"
        :selected="selected"
        :config="config"
        :customer-data="customerData"
        @select="emit('select')"
        @ready="(ready: boolean, reason?: string) => emit('state', { ready, reason: reason ?? '' })"
        @data="(data: Record<string, unknown>) => emit('state', { data })"
        @takeover="(takesOver: boolean) => emit('state', { takesOver })"
    />
</template>
