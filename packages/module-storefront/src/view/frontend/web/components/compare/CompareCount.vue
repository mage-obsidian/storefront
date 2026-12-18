<!--
 This file is part of the MageObsidian - Storefront project.

 SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { computed } from "vue";
import Icon from "MageObsidian_ModernFrontend::elements/Icon";
import { useCustomerData } from "MageObsidian_ModernFrontend::js/customer-data";
import { list, shape } from "MageObsidian_ModernFrontend::js/payload";
import { digitNudge } from "MageObsidian_Storefront::js/digitNudge";

withDefaults(defineProps<{ label?: string }>(), { label: () => i18n.$t("in your compare list") });

const compareSection = shape({ items: list(shape({})) });

const customerData = useCustomerData();
const count = computed(
    () => compareSection(customerData.section("compare-products"))?.items.length ?? 0,
);
</script>

<template>
    <span class="compare-count relative inline-flex items-center" data-allow-mismatch="children">
        <Icon name="view-columns" set="outline" class="h-5 w-5" />
        <span
            v-if="count > 0"
            class="compare-count__badge mo-badge"
            aria-hidden="true"
        ><span :style="{ translate: digitNudge(count) }">{{ count }}</span></span>
        <span class="sr-only" role="status" aria-live="polite">{{ count }} {{ label }}</span>
    </span>
</template>
