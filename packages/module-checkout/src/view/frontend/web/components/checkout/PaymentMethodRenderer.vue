<!--
 This file is part of the MageObsidian - Checkout project.

 SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { defineAsyncComponent, markRaw, onErrorCaptured, ref } from "vue";
import { loadRendererScripts, rendererSource, type RendererScript } from "MageObsidian_Checkout::js/renderer-source";

const props = withDefaults(
    defineProps<{
        code: string;
        title: string;
        component: string;
        selected: boolean;
        config: Record<string, unknown>;
        customerData: Record<string, unknown>;
        scripts?: RendererScript[];
    }>(),
    { scripts: () => [] },
);

const emit = defineEmits<{
    (event: "select"): void;
    (event: "failed", code: string): void;
    (event: "state", patch: Record<string, unknown>): void;
}>();

const broken = ref(false);

const source = rendererSource(props.component, import.meta.url);

async function loadRenderer() {
    if (source === null) {
        throw new Error(`Refusing a renderer outside the static base: ${props.component}`);
    }
    const { failedRequired, failed } = await loadRendererScripts(props.scripts);
    if (failedRequired) {
        throw new Error(`A script the payment method requires did not load: ${failed.join(", ")}`);
    }
    return import(/* @vite-ignore */ source);
}

const renderer = markRaw(defineAsyncComponent(loadRenderer));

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
        @headers="(headers: Record<string, string>) => emit('state', { headers })"
    />
</template>
