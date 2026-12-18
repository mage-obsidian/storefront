<!--
 This file is part of the MageObsidian - Customer project.

 SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { computed, ref, onMounted, nextTick, useId } from "vue";
import { onClickOutside } from "@vueuse/core";
import { useCustomerData } from "MageObsidian_ModernFrontend::js/customer-data";
import { shape, text } from "MageObsidian_ModernFrontend::js/payload";

// Before customer-data lands neither branch is true. The last branch renders the
// pre-paint hint rather than nothing, so the server always has a state to hand
// over and the island adopts it instead of clearing the header and painting it
// again; `.mo-prepaint-guest` still decides whether the hint is visible.
//
// The signed-in branch is `max-sm:hidden`, not `hidden sm:block`: in Tailwind v4
// the display-utility sort order lets `hidden` win over `sm:block`, so the
// disclosure would stay hidden on desktop. The note lives here rather than in the
// template because a comment beside the root branches makes the component a
// fragment, which no server markup can be adopted into.
//
// Header account state. Reads the engine's customer-data `customer` section, so
// it reflects sign-in/out reactively and stays FPC-safe (the name is never baked
// into cached HTML). Guests get a plain "Sign In" link; signed-in customers get
// a disclosure (a button toggling a list of account links) — intentionally not
// an ARIA menu widget, since the items are navigation links. A <noscript> link in
// the Twig is the no-JS fallback. Mirrors the Switcher disclosure a11y pattern.

const customerSection = shape({ firstname: text(""), fullname: text("") });

interface AccountLinks {
    label: string;
    url: string;
}

const props = withDefaults(
    defineProps<{
        accountUrl?: string;
        loginUrl?: string;
        registerUrl?: string;
        logoutUrl?: string;
        ordersUrl?: string;
        addressesUrl?: string;
        // i18n labels (resolved in Twig).
        signInLabel?: string;
        createAccountLabel?: string;
        menuLabel?: string;
        myAccountLabel?: string;
        myOrdersLabel?: string;
        addressBookLabel?: string;
        signOutLabel?: string;
    }>(),
    {
        accountUrl: "",
        loginUrl: "",
        registerUrl: "",
        logoutUrl: "",
        ordersUrl: "",
        addressesUrl: "",
        signInLabel: () => i18n.$t("Sign In"),
        createAccountLabel: () => i18n.$t("Create an Account"),
        menuLabel: () => i18n.$t("Account menu"),
        myAccountLabel: () => i18n.$t("My Account"),
        myOrdersLabel: () => i18n.$t("My Orders"),
        addressBookLabel: () => i18n.$t("Address Book"),
        signOutLabel: () => i18n.$t("Sign Out"),
    },
);

const customerData = useCustomerData();
const section = computed(() => customerSection(customerData.section("customer")));

// Only flipped after mounting: customer-data is read from localStorage, which
// the server cannot see, so branching on it during the first render would make
// that render disagree with the markup being adopted and Vue would discard the
// island. The real branch is patched in on the same frame.
const hydrated = ref(false);
onMounted(() => {
    hydrated.value = true;
});

const isKnownGuest = computed(
    () => typeof customerData.isStale === "function" && !customerData.isStale(),
);
const known = computed(() => hydrated.value && (section.value !== null || isKnownGuest.value));
const isLoggedIn = computed(() => Boolean(section.value?.firstname || section.value?.fullname));
const displayName = computed(() => section.value?.firstname || props.menuLabel);

const links = computed<AccountLinks[]>(() => [
    { label: props.myAccountLabel, url: props.accountUrl },
    { label: props.myOrdersLabel, url: props.ordersUrl },
    { label: props.addressBookLabel, url: props.addressesUrl },
]);

const open = ref(false);
const root = ref<HTMLElement | null>(null);
const trigger = ref<HTMLElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const panelId = useId();

const openPanel = (): void => {
    open.value = true;
    nextTick(() => panel.value?.querySelector("a")?.focus());
};

const close = (returnFocus = true): void => {
    if (!open.value) {
        return;
    }
    open.value = false;
    if (returnFocus) {
        trigger.value?.focus();
    }
};

const toggle = (): void => (open.value ? close(false) : openPanel());

onClickOutside(root, () => close(false));
</script>

<template>
    <span v-if="known && !isLoggedIn" class="mo-account-slot hidden items-center gap-4 sm:inline-flex">
        <a :href="loginUrl" class="whitespace-nowrap transition-colors hover:text-ink">{{ signInLabel }}</a>
        <a
            v-if="registerUrl"
            :href="registerUrl"
            class="whitespace-nowrap transition-colors hover:text-ink"
        >{{ createAccountLabel }}</a>
    </span>

    <div v-else-if="known" ref="root" class="mo-account-slot relative max-sm:hidden" @keydown.escape="close()">
        <button
            ref="trigger"
            type="button"
            class="inline-flex items-center gap-1 font-mono text-eyebrow uppercase tracking-mono text-ink-soft transition-colors hover:text-ink"
            aria-haspopup="true"
            :aria-controls="panelId"
            :aria-label="`${menuLabel} — ${displayName}`"
            :aria-expanded="open ? 'true' : 'false'"
            @click="toggle"
        >
            {{ displayName }}
            <svg class="h-3 w-3 transition-transform" :class="open ? 'rotate-180' : ''" fill="none" stroke="currentColor" stroke-width="1.6" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
            </svg>
        </button>

        <ul
            v-if="open"
            :id="panelId"
            ref="panel"
            :aria-label="menuLabel"
            class="absolute right-0 z-40 mt-2 w-max min-w-[10rem] max-w-[18rem] rounded-edge border border-ash-200 bg-alabaster py-1 shadow-xl"
        >
            <li v-for="link in links" :key="link.label">
                <a
                    :href="link.url"
                    class="block truncate px-4 py-2 font-mono text-eyebrow uppercase tracking-mono text-ink-soft transition-colors hover:bg-ash-100 hover:text-ink"
                    @click="close(false)"
                >{{ link.label }}</a>
            </li>
            <li class="mt-1 border-t border-ash-200 pt-1">
                <a
                    :href="logoutUrl"
                    class="block truncate px-4 py-2 font-mono text-eyebrow uppercase tracking-mono text-ink-soft transition-colors hover:bg-ash-100 hover:text-ink"
                    @click="close(false)"
                >{{ signOutLabel }}</a>
            </li>
        </ul>
    </div>

    <span
        v-else
        class="mo-prepaint-guest whitespace-nowrap font-mono text-eyebrow uppercase tracking-mono text-ink-soft"
    >{{ signInLabel }}</span>
</template>
