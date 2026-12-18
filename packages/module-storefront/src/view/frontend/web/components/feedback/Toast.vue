<!--
 This file is part of the MageObsidian - Storefront project.

 SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 SPDX-License-Identifier: MIT
-->
<script setup lang="ts">
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import { computed, nextTick, ref, watch, onMounted, onBeforeUnmount } from "vue";
import Icon from "MageObsidian_ModernFrontend::elements/Icon";
import {
    LEGACY_TOAST_EVENT,
    NotificationTone,
    admit,
    findDuplicate,
    onNotification,
    resolveToastPolicy,
    toastKey,
    type NotificationEvent,
} from "MageObsidian_Storefront::js/notifications";
import {
    NotificationRoute,
    activeModal,
    deferUntilClose,
    noticeRegion,
    routeNotification,
    showInRegion,
} from "MageObsidian_Storefront::js/notification-routing";

interface ToastItem extends NotificationEvent {
    id: number;
    key: string;
    count: number;
    persistent: boolean;
    duration: number | null;
}

interface Countdown {
    timer: ReturnType<typeof setTimeout> | null;
    remaining: number;
    startedAt: number;
}

const props = withDefaults(
    defineProps<{
        labels?: { dismiss?: string };
    }>(),
    { labels: () => ({}) },
);

const HOLD_POINTER = "pointer";
const HOLD_FOCUS = "focus";
const HOLD_HIDDEN = "hidden";

const TONE_STYLES: Record<NotificationTone, { bar: string; ink: string; icon: string }> = {
    [NotificationTone.Success]: {
        bar: "bg-accent",
        ink: "text-accent",
        icon: "check-circle",
    },
    [NotificationTone.Error]: {
        bar: "bg-danger",
        ink: "text-danger",
        icon: "exclamation-circle",
    },
    [NotificationTone.Warning]: {
        bar: "bg-sale",
        ink: "text-sale",
        icon: "exclamation-triangle",
    },
    [NotificationTone.Notice]: {
        bar: "bg-ash-400",
        ink: "text-ash-500",
        icon: "information-circle",
    },
};

let nextId = 0;
const toasts = ref<ToastItem[]>([]);
const paused = ref(false);
const countdowns = new Map<number, Countdown>();
const holds = new Set<string>();
const host = ref<HTMLElement | null>(null);
let restoreTarget: HTMLElement | null = null;
let unobserve: (() => void) | null = null;

const dismissLabel = computed(() => props.labels?.dismiss ?? i18n.$t("Dismiss"));

// Errors need their own assertive region from the start: swapping `aria-live`
// on a region that is already mounted is not reliably announced.
const regions = computed<
    { role: string; live: "polite" | "assertive"; items: ToastItem[] }[]
>(() => [
    {
        role: "status",
        live: "polite",
        items: toasts.value.filter((t) => t.tone !== NotificationTone.Error),
    },
    {
        role: "alert",
        live: "assertive",
        items: toasts.value.filter((t) => t.tone === NotificationTone.Error),
    },
]);

function styleFor(toast: ToastItem): { bar: string; ink: string; icon: string } {
    return TONE_STYLES[toast.tone] ?? TONE_STYLES[NotificationTone.Notice];
}

function clearCountdown(id: number): void {
    const countdown = countdowns.get(id);
    if (countdown?.timer) {
        clearTimeout(countdown.timer);
    }
    countdowns.delete(id);
}

function dismiss(id: number): void {
    clearCountdown(id);
    toasts.value = toasts.value.filter((t) => t.id !== id);
}

function arm(id: number, duration: number): void {
    countdowns.set(id, {
        timer: paused.value ? null : setTimeout(() => dismiss(id), duration),
        remaining: duration,
        startedAt: Date.now(),
    });
}

function receive(event: Partial<NotificationEvent>): void {
    if (!event.message) {
        return;
    }

    const normalized: NotificationEvent = {
        ...event,
        message: event.message,
        tone: event.tone ?? NotificationTone.Success,
    };
    const modal = activeModal();
    const route = routeNotification(normalized, modal);

    if (route === NotificationRoute.Toast || modal === null) {
        show(normalized);
        return;
    }

    const region = route === NotificationRoute.Dialog ? noticeRegion(modal) : null;
    if (region) {
        showInRegion(region, normalized, dismissLabel.value);
        return;
    }

    deferUntilClose(modal, normalized, receive);
}

function show({
    message,
    tone = NotificationTone.Success,
    html = false,
    durationMs,
}: Partial<NotificationEvent>): void {
    if (!message) {
        return;
    }

    const policy = resolveToastPolicy({ message, tone, html, durationMs });
    const key = toastKey({ message, tone, html });
    const existing = findDuplicate(toasts.value, key);
    if (existing) {
        existing.count += 1;
        if (policy.durationMs !== null) {
            clearCountdown(existing.id);
            arm(existing.id, policy.durationMs);
        }
        return;
    }

    const toast: ToastItem = {
        id: ++nextId,
        key,
        count: 1,
        message,
        tone,
        html,
        persistent: policy.persistent,
        duration: policy.durationMs,
    };
    const admitted = admit(toasts.value, toast);
    admitted.evicted.forEach((dropped) => clearCountdown(dropped.id));
    toasts.value = admitted.toasts;

    if (policy.durationMs !== null) {
        arm(toast.id, policy.durationMs);
    }
}

function restoreFocus(): void {
    const target = restoreTarget;
    restoreTarget = null;
    if (target?.isConnected) {
        target.focus();
    }
}

function close(id: number): void {
    const hadFocus = host.value?.contains(document.activeElement) ?? false;
    dismiss(id);
    holds.delete(HOLD_POINTER);
    holds.delete(HOLD_FOCUS);
    sync();
    if (hadFocus) {
        void nextTick(restoreFocus);
    }
}

function sync(): void {
    if (holds.size > 0) {
        pauseAll();
    } else {
        resumeAll();
    }
}

function hold(reason: string): void {
    holds.add(reason);
    sync();
}

function release(reason: string): void {
    holds.delete(reason);
    sync();
}

function pauseAll(): void {
    paused.value = true;
    countdowns.forEach((countdown) => {
        if (!countdown.timer) {
            return;
        }
        clearTimeout(countdown.timer);
        countdown.timer = null;
        countdown.remaining = Math.max(0, countdown.remaining - (Date.now() - countdown.startedAt));
    });
}

function resumeAll(): void {
    paused.value = false;
    countdowns.forEach((countdown, id) => {
        if (countdown.timer) {
            return;
        }
        countdown.startedAt = Date.now();
        countdown.timer = setTimeout(() => dismiss(id), countdown.remaining);
    });
}

function onFocusIn(event: FocusEvent): void {
    const origin = event.relatedTarget;
    if (origin instanceof HTMLElement && !host.value?.contains(origin)) {
        restoreTarget = origin;
    }
    hold(HOLD_FOCUS);
}

function onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget;
    if (next instanceof Node && (event.currentTarget as HTMLElement).contains(next)) {
        return;
    }
    release(HOLD_FOCUS);
}

function toastHolding(target: EventTarget | null): ToastItem | null {
    if (!(target instanceof Element)) {
        return null;
    }
    const row = target.closest<HTMLElement>("[data-toast-id]");
    const id = Number(row?.dataset.toastId);

    return toasts.value.find((toast) => toast.id === id) ?? null;
}

function onKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape" || event.defaultPrevented || toasts.value.length === 0) {
        return;
    }

    const focused = toastHolding(document.activeElement);
    const idle = document.activeElement === null || document.activeElement === document.body;
    const target = focused ?? (idle ? toasts.value[toasts.value.length - 1] : null);
    if (!target) {
        return;
    }

    event.preventDefault();
    close(target.id);
}

function onVisibilityChange(): void {
    if (document.hidden) {
        hold(HOLD_HIDDEN);
    } else {
        release(HOLD_HIDDEN);
    }
}

const onLegacyToast = (event: Event): void => receive((event as CustomEvent).detail ?? {});

function openLayer(): void {
    const element = host.value;
    if (!element || typeof element.showPopover !== "function") {
        return;
    }
    if (element.matches(":popover-open")) {
        element.hidePopover();
    }
    element.showPopover();
}

function closeLayer(): void {
    const element = host.value;
    if (element && typeof element.hidePopover === "function" && element.matches(":popover-open")) {
        element.hidePopover();
    }
}

function onAfterLeave(): void {
    if (toasts.value.length === 0) {
        closeLayer();
    }
}

function onPopoverToggle(event: Event): void {
    const toggled = event.target;
    if (toggled === host.value || toasts.value.length === 0) {
        return;
    }
    if ((event as ToggleEvent).newState === "open" && toggled instanceof HTMLElement && toggled.hasAttribute("popover")) {
        openLayer();
    }
}

watch(
    () => toasts.value.length,
    (length, previous) => {
        if (length > 0 && previous === 0) {
            void nextTick(openLayer);
        }
    },
);

onMounted(() => {
    unobserve = onNotification(receive);
    window.addEventListener(LEGACY_TOAST_EVENT, onLegacyToast);
    document.addEventListener("keydown", onKeydown);
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("toggle", onPopoverToggle, true);
    if (document.hidden) {
        hold(HOLD_HIDDEN);
    }
});

onBeforeUnmount(() => {
    unobserve?.();
    window.removeEventListener(LEGACY_TOAST_EVENT, onLegacyToast);
    document.removeEventListener("keydown", onKeydown);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    document.removeEventListener("toggle", onPopoverToggle, true);
    Array.from(countdowns.keys()).forEach(clearCountdown);
});
</script>

<template>
    <div ref="host" popover="manual" class="toast-host pointer-events-none fixed inset-x-0 bottom-0 flex flex-col items-center gap-2 px-4 sm:items-end print:hidden">
        <div
            v-for="region in regions"
            :key="region.role"
            :role="region.role"
            :aria-live="region.live"
            aria-atomic="true"
            class="relative flex w-full flex-col items-center gap-2 sm:items-end"
        >
            <TransitionGroup name="obsidian-toast" @after-leave="onAfterLeave">
                <div
                    v-for="toast in region.items"
                    :key="toast.id"
                    class="pointer-events-none flex w-full justify-center sm:justify-end"
                >
                    <div
                        class="obsidian-toast pointer-events-auto relative flex w-full gap-3 overflow-hidden rounded-edge border border-ash-200 bg-alabaster-raised/95 py-3 pl-4 pr-2 text-ink shadow-xl backdrop-blur-md sm:w-96"
                        :class="{ 'obsidian-toast--paused': paused }"
                        :data-toast-id="toast.id"
                        :data-persistent="toast.persistent ? 'true' : undefined"
                        :style="toast.duration === null ? undefined : { '--obsidian-toast-duration': `${toast.duration}ms` }"
                        @mouseenter="hold(HOLD_POINTER)"
                        @mouseleave="release(HOLD_POINTER)"
                        @focusin="onFocusIn"
                        @focusout="onFocusOut"
                    >
                        <span
                            class="absolute inset-y-0 left-0 w-0.5"
                            :class="styleFor(toast).bar"
                            aria-hidden="true"
                        ></span>
                        <Icon
                            :name="styleFor(toast).icon"
                            set="solid"
                            :size="20"
                            class="mt-px h-5 w-5 shrink-0"
                            :class="styleFor(toast).ink"
                        />
                        <div
                            class="min-w-0 flex-1 text-sm leading-snug [&_a]:font-medium [&_a]:underline [&_a]:underline-offset-2"
                        >
                            <span v-if="toast.html" v-html-safe="toast.message"></span>
                            <span v-else>{{ toast.message }}</span>
                            <span v-if="toast.count > 1" class="ml-1 text-ash-500" data-toast-count>&times;{{ toast.count }}</span>
                        </div>
                        <button
                            type="button"
                            class="h-6 w-6 shrink-0 self-start rounded-full text-ash-500 transition-colors hover:text-ink focus-visible:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-current"
                            :aria-label="dismissLabel"
                            @click="close(toast.id)"
                        >
                            <Icon name="x-mark" set="outline" class="mx-auto h-3.5 w-3.5" />
                        </button>
                        <span
                            v-if="!toast.persistent"
                            class="obsidian-toast__countdown absolute inset-x-0 bottom-0 h-0.5 origin-left"
                            aria-hidden="true"
                        ></span>
                    </div>
                </div>
            </TransitionGroup>
        </div>
    </div>
</template>
