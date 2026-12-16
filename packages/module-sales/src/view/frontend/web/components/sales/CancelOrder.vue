<!--
 This file is part of the MageObsidian - Sales project.

 SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { ref, useTemplateRef } from "vue";
import Field from "MageObsidian_Storefront::form/Field";
import { bool, shape, text } from "MageObsidian_ModernFrontend::js/payload";
import { getFormKey } from "MageObsidian_Storefront::js/form-key-provider";
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";

// Order cancellation island. Replaces Luma's RequireJS `cancelOrderModal`: a
// "Cancel Order" action that opens an accessible <dialog>, collects a reason and
// posts it with the form key to the module's cancel action. The server gates
// availability via the OrderCancellationUi Config ViewModel, so this only mounts
// when cancellable. On success the page reloads to show the new status; errors
// surface in the dialog.
interface Labels {
    cancel?: string;
    title?: string;
    prompt?: string;
    confirm?: string;
    close?: string;
    submitting?: string;
    failure?: string;
}

const props = withDefaults(
    defineProps<{
        orderId: number | string;
        realOrderId: string;
        // The reasons config is a keyed map (reason1..reasonN) server-side, so it
        // arrives as an object; normalize to a list of descriptions.
        reasons: string[] | Record<string, string>;
        cancelUrl?: string;
        graphqlUrl?: string;
        labels?: Labels;
    }>(),
    {
        labels: () => ({}),
    },
);

const t = props.labels;
const reasonList: string[] = Array.isArray(props.reasons)
    ? props.reasons
    : Object.values(props.reasons);
const dialog = useTemplateRef<HTMLDialogElement>("dialog");
const reason = ref(reasonList[0] ?? "");
const submitting = ref(false);
const error = ref("");

const CANCEL_PATH = "mageobsidian-sales/order/cancel";
const FAILURE = t.failure ?? i18n.$t("Unable to cancel the order.");
const answer = shape({ success: bool(false), message: text("") });

const endpoint = (): string =>
    props.cancelUrl || new URL(CANCEL_PATH, props.graphqlUrl ?? document.baseURI).toString();

function open(): void {
    error.value = "";
    dialog.value?.showModal();
}

function close(): void {
    dialog.value?.close();
}

async function submit(): Promise<void> {
    submitting.value = true;
    error.value = "";
    try {
        const body = new FormData();
        body.set("form_key", getFormKey());
        body.set("order_id", String(props.orderId));
        body.set("reason", reason.value);
        const response = await fetch(endpoint(), {
            method: "POST",
            credentials: "same-origin",
            headers: {
                Accept: "application/json",
                "X-Requested-With": "XMLHttpRequest",
            },
            body,
        });
        const result = answer(await response.json());
        if (!response.ok || result?.success !== true) {
            error.value = result?.message || FAILURE;
            submitting.value = false;
            return;
        }
        window.location.reload();
    } catch {
        error.value = FAILURE;
        submitting.value = false;
    }
}

const reasonOptions = reasonList.map((r) => ({ value: r, label: r }));
</script>

<template>
    <button
        type="button"
        class="btn btn--outline px-5"
        @click="open"
    >
        {{ t.cancel }}
    </button>

    <dialog
        ref="dialog"
        class="w-full max-w-md rounded-edge border border-ash-200 bg-alabaster p-6 text-ink backdrop:bg-ink/40"
        @cancel="close"
    >
        <h2 class="font-display text-lg text-ink">
            {{ t.title }} <span class="text-ink-soft">#{{ props.realOrderId }}</span>
        </h2>

        <Field
            :id="`cancel-reason-${props.orderId}`"
            v-model="reason"
            class="mt-4"
            :label="t.prompt"
            type="select"
            :options="reasonOptions"
        />

        <div data-dialog-notices role="alert"></div>

        <p v-if="error" role="alert" class="form-banner mt-3">{{ error }}</p>

        <div class="mt-6 flex justify-end gap-4">
            <button
                type="button"
                class="btn btn--outline px-5"
                @click="close"
            >
                {{ t.close }}
            </button>
            <button
                type="button"
                :disabled="submitting"
                class="btn btn--solid px-5"
                @click="submit"
            >
                {{ submitting ? t.submitting : t.confirm }}
            </button>
        </div>
    </dialog>
</template>
