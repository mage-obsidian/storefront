<!--
 This file is part of the MageObsidian - Checkout project.

 SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { onErrorCaptured, ref } from "vue";

const props = defineProps<{ name: string }>();

const emit = defineEmits<{ (event: "failed", name: string, error: unknown): void }>();

const failed = ref(false);

onErrorCaptured((error) => {
    failed.value = true;
    emit("failed", props.name, error);
    return false;
});
</script>

<template>
    <slot v-if="!failed" />
</template>
