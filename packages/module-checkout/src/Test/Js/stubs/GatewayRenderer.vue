<!--
 This file is part of the MageObsidian - Checkout project.

 SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { onMounted } from "vue";

defineProps<{ code: string; title: string; selected: boolean; config: Record<string, unknown> }>();

const emit = defineEmits<{
    (event: "ready", ready: boolean, reason?: string): void;
    (event: "headers", headers: Record<string, string>): void;
    (event: "takeover", takesOver: boolean): void;
}>();

onMounted(() => {
    emit("ready", false, "Confirm in the gateway");
    emit("headers", { "X-Idempotency-Key": "key-1" });
    emit("takeover", true);
});
</script>

<template>
    <div data-gateway-renderer />
</template>
