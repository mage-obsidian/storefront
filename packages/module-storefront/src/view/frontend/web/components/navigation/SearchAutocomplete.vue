<!--
 This file is part of the MageObsidian - Storefront project.

 SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { ref, computed, onBeforeUnmount, nextTick, useId, watch } from "vue";
import { onClickOutside } from "@vueuse/core";
import { list, shape, text as plainText } from "MageObsidian_ModernFrontend::js/payload";
import Icon from "MageObsidian_ModernFrontend::elements/Icon";
import events from "MageObsidian_ModernFrontend::js/events";
import { MutationPhase } from "mage-obsidian/runtime/mutationEvent.ts";
import {
    SEARCH_QUERY_CHANGE_EVENT,
    SearchOperation,
    searchEvent,
    type SearchSuggestion,
} from "MageObsidian_Storefront::js/search-events";

// Header quick-search. An icon button toggles a panel holding a real
// <form method="get"> that submits to the native search results URL — so search
// works the moment the markup exists (the Twig template also ships a <noscript>
// form for the no-JS path). On top of that the island adds an accessible
// combobox: as you type past minLength it fetches Magento's native
// search/ajax/suggest endpoint (term suggestions: {title, num_results}) and
// exposes them as a listbox with full keyboard support. Choosing a suggestion
// runs that search; pressing Enter with no active option submits the form.
interface SearchLabels {
    search?: string;
    placeholder?: string;
    submit?: string;
    close?: string;
    results?: string;
    suggestionCount?: string;
    noSuggestions?: string;
}

const props = withDefaults(
    defineProps<{
        actionUrl: string;
        queryParam?: string;
        queryValue?: string;
        suggestUrl?: string;
        minLength?: number;
        maxLength?: number;
        suggestionsEnabled?: boolean;
        labels?: SearchLabels;
    }>(),
    {
        queryParam: "q",
        queryValue: "",
        suggestUrl: "",
        minLength: 3,
        maxLength: 128,
        suggestionsEnabled: true,
        labels: () => ({}),
    },
);

const text = computed(() => ({
    search: props.labels.search ?? i18n.$t("Search"),
    placeholder: props.labels.placeholder ?? i18n.$t("Search the store"),
    submit: props.labels.submit ?? i18n.$t("Search"),
    close: props.labels.close ?? i18n.$t("Close search"),
    results: props.labels.results ?? i18n.$t("Search suggestions"),
    suggestionCount: props.labels.suggestionCount ?? "{count} suggestions available",
    noSuggestions: props.labels.noSuggestions ?? i18n.$t("No suggestions"),
}));

const open = ref(false);
const term = ref(props.queryValue);
const searchSuggestions = list(shape({ title: plainText(""), num_results: plainText(undefined) }));

const suggestions = ref<SearchSuggestion[]>([]);
const activeIndex = ref(-1);
const statusMessage = ref("");

const root = ref<HTMLElement | null>(null);
const trigger = ref<HTMLElement | null>(null);
const input = ref<HTMLInputElement | null>(null);
const listboxId = useId();
const panelId = useId();

let debounce: ReturnType<typeof setTimeout> | undefined;
let activeController: AbortController | null = null;

function cancelRequest(): void {
    activeController?.abort();
    activeController = null;
}

const isAbort = (error: unknown): boolean => error instanceof DOMException && error.name === "AbortError";

const showList = computed(() => open.value && suggestions.value.length > 0);
const optionId = (index: number): string => `${listboxId}-opt-${index}`;
const activeId = computed(() => (activeIndex.value >= 0 ? optionId(activeIndex.value) : undefined));

const suggestUrlFor = (query: string): string => {
    const sep = props.suggestUrl.includes("?") ? "&" : "?";
    return `${props.suggestUrl}${sep}${props.queryParam}=${encodeURIComponent(query)}`;
};

const resultUrlFor = (query: string): string => {
    const sep = props.actionUrl.includes("?") ? "&" : "?";
    return `${props.actionUrl}${sep}${props.queryParam}=${encodeURIComponent(query)}`;
};

async function fetchSuggestions(query: string): Promise<void> {
    cancelRequest();
    if (!props.suggestionsEnabled || !props.suggestUrl || query.length < props.minLength) {
        suggestions.value = [];
        activeIndex.value = -1;
        statusMessage.value = "";
        return;
    }

    const controller = new AbortController();
    activeController = controller;

    const request = await events.dispatch(searchEvent(MutationPhase.Before), {
        operation: SearchOperation.Suggest,
        cancelled: false,
        query,
        url: suggestUrlFor(query),
    });
    if (request.cancelled || controller.signal.aborted) {
        return;
    }

    let result: SearchSuggestion[] = [];
    let failed = false;
    try {
        const response = await fetch(request.url, {
            headers: { "X-Requested-With": "XMLHttpRequest" },
            signal: controller.signal,
        });
        if (!response.ok) {
            failed = true;
        } else {
            result = searchSuggestions(await response.json()).filter((item) => item.title);
        }
    } catch (error) {
        if (isAbort(error) || controller.signal.aborted) {
            return;
        }
        failed = true;
    }

    if (controller.signal.aborted) {
        return;
    }

    suggestions.value = failed ? [] : result;
    activeIndex.value = -1;
    statusMessage.value = failed ? "" : announce(result.length);
    if (activeController === controller) {
        activeController = null;
    }

    await events.dispatch(searchEvent(MutationPhase.After), { ...request, result });
    if (failed) {
        await events.dispatch(searchEvent(MutationPhase.Failed), { ...request, result });
    }
}

const announce = (count: number): string =>
    count > 0 ? text.value.suggestionCount.replace("{count}", String(count)) : text.value.noSuggestions;

watch(term, (value) => {
    const query = value.trim();
    void events.dispatch(SEARCH_QUERY_CHANGE_EVENT, { query }, { mirror: false });
    clearTimeout(debounce);
    debounce = setTimeout(() => fetchSuggestions(query), 200);
});

function openPanel(): void {
    open.value = true;
    nextTick(() => input.value?.focus());
}

function close(returnFocus = true): void {
    if (!open.value) {
        return;
    }
    open.value = false;
    activeIndex.value = -1;
    clearTimeout(debounce);
    cancelRequest();
    statusMessage.value = "";
    if (returnFocus) {
        trigger.value?.focus();
    }
}

onClickOutside(root, () => close(false));

const toggle = (): void => (open.value ? close(false) : openPanel());

function move(step: number): void {
    if (suggestions.value.length === 0) {
        return;
    }
    const count = suggestions.value.length;
    activeIndex.value = (activeIndex.value + step + count) % count;
}

function selectSuggestion(suggestion: SearchSuggestion): void {
    window.location.href = resultUrlFor(suggestion.title);
}

// Enter on an active option runs that suggestion; otherwise let the form submit
// the typed term natively (return true so @keydown.enter does not preventDefault).
function onEnter(event: KeyboardEvent): void {
    if (activeIndex.value >= 0 && suggestions.value[activeIndex.value]) {
        event.preventDefault();
        selectSuggestion(suggestions.value[activeIndex.value]);
    }
}

onBeforeUnmount(() => {
    clearTimeout(debounce);
    cancelRequest();
});

defineExpose({ suggestions, activeIndex, open, fetchSuggestions });
</script>

<template>
    <div ref="root" class="relative" @keydown.escape.prevent="close()">
        <button
            ref="trigger"
            type="button"
            class="inline-flex h-10 w-10 items-center justify-center transition-colors hover:text-ink"
            :aria-label="text.search"
            :aria-expanded="open ? 'true' : 'false'"
            :aria-controls="panelId"
            @click="toggle"
        >
            <Icon name="magnifying-glass" set="outline" class="h-5 w-5" />
        </button>

        <div
            v-if="open"
            :id="panelId"
            class="absolute right-0 z-40 mt-3 w-[min(22rem,calc(100vw-2rem))] rounded-edge border border-ash-200 bg-alabaster p-3 shadow-xl"
        >
            <form :action="actionUrl" method="get" role="search" class="flex items-center gap-2">
                <input
                    ref="input"
                    v-model="term"
                    type="text"
                    :name="queryParam"
                    :maxlength="maxLength"
                    :placeholder="text.placeholder"
                    autocomplete="off"
                    role="combobox"
                    aria-autocomplete="list"
                    :aria-controls="listboxId"
                    :aria-expanded="showList ? 'true' : 'false'"
                    :aria-activedescendant="activeId"
                    :aria-label="text.search"
                    class="w-full rounded-edge border border-ash-300 bg-transparent px-3 py-2 font-mono text-sm text-ink focus:border-ink focus:outline-none"
                    @keydown.down.prevent="move(1)"
                    @keydown.up.prevent="move(-1)"
                    @keydown.enter="onEnter"
                >
                <button
                    type="submit"
                    :aria-label="text.submit"
                    class="btn btn--solid btn--icon shrink-0"
                >
                    <Icon name="magnifying-glass" set="outline" class="h-4 w-4" />
                </button>
            </form>

            <p class="sr-only" role="status" aria-live="polite" data-search-status>{{ statusMessage }}</p>

            <ul
                v-show="showList"
                :id="listboxId"
                role="listbox"
                :aria-label="text.results"
                class="mt-2 max-h-80 overflow-y-auto"
            >
                <li
                    v-for="(suggestion, index) in suggestions"
                    :id="optionId(index)"
                    :key="suggestion.title"
                    role="option"
                    :aria-selected="index === activeIndex ? 'true' : 'false'"
                    class="flex cursor-pointer items-center justify-between gap-3 rounded-edge px-3 py-2 font-mono text-sm transition-colors"
                    :class="index === activeIndex ? 'bg-ash-100 text-ink' : 'text-ink-soft hover:bg-ash-100 hover:text-ink'"
                    @mousedown.prevent="selectSuggestion(suggestion)"
                    @mousemove="activeIndex = index"
                >
                    <span class="truncate">{{ suggestion.title }}</span>
                    <span v-if="suggestion.num_results" class="shrink-0 text-eyebrow text-ash-500">{{ suggestion.num_results }}</span>
                </li>
            </ul>
        </div>
    </div>
</template>
