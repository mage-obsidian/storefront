// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { computed, onBeforeUnmount, ref, watch, type Ref } from "vue";
import { list, shape, text as plainText } from "MageObsidian_ModernFrontend::js/payload";
import events from "MageObsidian_ModernFrontend::js/events";
import { MutationPhase } from "mage-obsidian/runtime/mutationEvent.ts";
import {
    SEARCH_QUERY_CHANGE_EVENT,
    SearchOperation,
    searchEvent,
    type SearchSuggestion,
} from "MageObsidian_Storefront::js/search-events";

export const SUGGEST_DEBOUNCE_MS = 200;

export interface SearchSuggestOptions {
    term: Ref<string>;
    suggestUrl: string;
    actionUrl: string;
    queryParam: string;
    minLength: number;
    enabled: boolean;
    countLabel: string;
    emptyLabel: string;
}

const searchSuggestions = list(shape({ title: plainText(""), num_results: plainText(undefined) }));

const isAbort = (error: unknown): boolean => error instanceof DOMException && error.name === "AbortError";

export function useSearchSuggest(options: SearchSuggestOptions) {
    const suggestions = ref<SearchSuggestion[]>([]);
    const activeIndex = ref(-1);
    const statusMessage = ref("");
    let debounce: ReturnType<typeof setTimeout> | undefined;
    let activeController: AbortController | null = null;

    const hasList = computed(() => suggestions.value.length > 0);

    function cancelRequest(): void {
        activeController?.abort();
        activeController = null;
    }

    function suggestUrlFor(query: string): string {
        const separator = options.suggestUrl.includes("?") ? "&" : "?";
        return `${options.suggestUrl}${separator}${options.queryParam}=${encodeURIComponent(query)}`;
    }

    function resultUrlFor(query: string): string {
        const separator = options.actionUrl.includes("?") ? "&" : "?";
        return `${options.actionUrl}${separator}${options.queryParam}=${encodeURIComponent(query)}`;
    }

    const announce = (count: number): string =>
        count > 0 ? options.countLabel.replace("{count}", String(count)) : options.emptyLabel;

    async function fetchSuggestions(query: string): Promise<void> {
        cancelRequest();
        if (!options.enabled || !options.suggestUrl || query.length < options.minLength) {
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

    watch(options.term, (value) => {
        const query = value.trim();
        void events.dispatch(SEARCH_QUERY_CHANGE_EVENT, { query }, { mirror: false });
        clearTimeout(debounce);
        debounce = setTimeout(() => fetchSuggestions(query), SUGGEST_DEBOUNCE_MS);
    });

    function move(step: number): void {
        const count = suggestions.value.length;
        if (count === 0) {
            return;
        }
        activeIndex.value = (activeIndex.value + step + count) % count;
    }

    function selectSuggestion(suggestion: SearchSuggestion): void {
        window.location.href = resultUrlFor(suggestion.title);
    }

    function onEnter(event: KeyboardEvent): void {
        const active = suggestions.value[activeIndex.value];
        if (active) {
            event.preventDefault();
            selectSuggestion(active);
        }
    }

    function reset(): void {
        activeIndex.value = -1;
        clearTimeout(debounce);
        cancelRequest();
        statusMessage.value = "";
    }

    onBeforeUnmount(() => {
        clearTimeout(debounce);
        cancelRequest();
    });

    return {
        suggestions,
        activeIndex,
        statusMessage,
        hasList,
        fetchSuggestions,
        move,
        onEnter,
        selectSuggestion,
        reset,
    };
}
