<!--
 This file is part of the MageObsidian - Storefront project.

 SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { computed, onMounted, ref, useId } from "vue";
import Icon from "MageObsidian_ModernFrontend::elements/Icon";
import { useSearchSuggest } from "MageObsidian_Storefront::js/search-suggest";

interface SearchLabels {
    search?: string;
    placeholder?: string;
    submit?: string;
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
    results: props.labels.results ?? i18n.$t("Search suggestions"),
    suggestionCount: props.labels.suggestionCount ?? "{count} suggestions available",
    noSuggestions: props.labels.noSuggestions ?? i18n.$t("No suggestions"),
}));

const term = ref(props.queryValue);
const input = ref<HTMLInputElement | null>(null);
const listboxId = useId();

const { suggestions, activeIndex, statusMessage, hasList, fetchSuggestions, move, onEnter, selectSuggestion } =
    useSearchSuggest({
        term,
        suggestUrl: props.suggestUrl,
        actionUrl: props.actionUrl,
        queryParam: props.queryParam,
        minLength: props.minLength,
        enabled: props.suggestionsEnabled,
        countLabel: text.value.suggestionCount,
        emptyLabel: text.value.noSuggestions,
    });

const optionId = (index: number): string => `${listboxId}-opt-${index}`;
const activeId = computed(() => (activeIndex.value >= 0 ? optionId(activeIndex.value) : undefined));

onMounted(() => {
    const typed = input.value?.value ?? "";
    if (typed !== term.value) {
        term.value = typed;
    } else if (term.value.trim() !== "") {
        void fetchSuggestions(term.value.trim());
    }
});

defineExpose({ suggestions, activeIndex, fetchSuggestions });
</script>

<template>
    <div class="p-3">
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
                :aria-expanded="hasList ? 'true' : 'false'"
                :aria-activedescendant="activeId"
                :aria-label="text.search"
                class="w-full rounded-edge border border-ash-300 bg-transparent px-3 py-2 font-mono text-sm text-ink focus:border-ink focus:outline-none"
                @keydown.down.prevent="move(1)"
                @keydown.up.prevent="move(-1)"
                @keydown.enter="onEnter"
            />
            <button type="submit" :aria-label="text.submit" class="btn btn--solid btn--icon shrink-0">
                <Icon name="magnifying-glass" set="outline" class="h-4 w-4" />
            </button>
        </form>

        <p class="sr-only" role="status" aria-live="polite" data-search-status>{{ statusMessage }}</p>

        <ul
            v-if="hasList"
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
</template>
