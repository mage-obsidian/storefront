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
import { map, shape, text } from "MageObsidian_ModernFrontend::js/payload";
import { digitNudge } from "MageObsidian_Storefront::js/digitNudge";

withDefaults(defineProps<{ label?: string }>(), { label: () => i18n.$t("in your wish list") });

const wishlistSection = shape({ saved: map(text("")) });

const customerData = useCustomerData();
const count = computed(
    () => Object.keys(wishlistSection(customerData.section("wishlist"))?.saved ?? {}).length,
);
</script>

<template>
    <span class="wishlist-count relative inline-flex items-center" data-allow-mismatch="children">
        <Icon name="heart" set="outline" class="h-5 w-5" />
        <span
            v-if="count > 0"
            class="wishlist-count__badge mo-badge"
            aria-hidden="true"
        ><span :style="{ translate: digitNudge(count) }">{{ count }}</span></span>
        <span class="sr-only" role="status" aria-live="polite">{{ count }} {{ label }}</span>
    </span>
</template>
