// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { lockScroll, unlockScroll } from "MageObsidian_Storefront::js/scroll-lock";

export const HOVER_ITEM = "[data-layer-hover]";
export const TRIGGER = "[data-layer-trigger]";
export const PANEL = "[data-layer-panel]";
export const DIALOG = "dialog[data-layer-dialog]";
export const DIALOG_OPEN = "[data-dialog-open]";
export const DIALOG_CLOSE = "[data-dialog-close]";
export const ACCORDION_TOGGLE = "[data-accordion-toggle]";
export const MEASURED_ATTRIBUTE = "data-layer-measured";
export const DESKTOP_QUERY = "(min-width: 64rem)";

export const HOVER_OPEN_DELAY = 120;
export const HOVER_CLOSE_DELAY = 180;
export const VIEWPORT_MARGIN = 16;

export interface LayerDeps {
    canHover(): boolean;
    supportsPositionArea(): boolean;
    supportsInvokerSource(): boolean;
    supportsCommands(): boolean;
    isPopoverOpen(panel: HTMLElement): boolean;
    viewport(): { width: number; height: number };
    onDesktop(listener: () => void): void;
    lock(): void;
    unlock(): void;
}

export const browserDeps: LayerDeps = {
    canHover: () => window.matchMedia("(hover: hover)").matches,
    supportsPositionArea: () =>
        typeof CSS !== "undefined" && CSS.supports("position-area", "bottom"),
    supportsInvokerSource: () =>
        typeof ToggleEvent !== "undefined" && "source" in ToggleEvent.prototype,
    supportsCommands: () => "command" in HTMLButtonElement.prototype,
    isPopoverOpen: (panel) => {
        try {
            return panel.matches(":popover-open");
        } catch {
            return false;
        }
    },
    viewport: () => ({ width: window.innerWidth, height: window.innerHeight }),
    onDesktop: (listener) => {
        window.matchMedia(DESKTOP_QUERY).addEventListener("change", (event) => {
            if (event.matches) {
                listener();
            }
        });
    },
    lock: () => lockScroll(document),
    unlock: () => unlockScroll(document),
};

interface PopoverElement extends HTMLElement {
    showPopover(options?: { source?: HTMLElement }): void;
    hidePopover(): void;
}

const popover = (element: HTMLElement): PopoverElement => element as PopoverElement;

function triggerFor(panel: HTMLElement, root: ParentNode): HTMLElement | null {
    if (panel.id !== "") {
        const invoker = root.querySelector<HTMLElement>(`[popovertarget="${panel.id}"]`);
        if (invoker) {
            return invoker;
        }
    }

    return panel.closest(HOVER_ITEM)?.querySelector<HTMLElement>(TRIGGER) ?? null;
}

export function placePanel(panel: HTMLElement, trigger: HTMLElement, deps: LayerDeps): void {
    const hoverItem = trigger.closest<HTMLElement>(HOVER_ITEM);
    const hoverRect = hoverItem?.getBoundingClientRect();
    const rect =
        hoverRect && (hoverRect.width > 0 || hoverRect.height > 0)
            ? hoverRect
            : trigger.getBoundingClientRect();
    const viewport = deps.viewport();
    panel.style.setProperty("--layer-top", `${rect.bottom}px`);
    panel.style.setProperty("--layer-left", `${rect.left}px`);
    panel.style.setProperty("--layer-right", `${Math.max(0, viewport.width - rect.right)}px`);
    panel.style.setProperty(
        "--layer-max-height",
        `${Math.max(0, viewport.height - rect.bottom - VIEWPORT_MARGIN)}px`,
    );
    panel.setAttribute(MEASURED_ATTRIBUTE, "");
}

export function clearPlacement(panel: HTMLElement): void {
    for (const property of ["--layer-top", "--layer-left", "--layer-right", "--layer-max-height"]) {
        panel.style.removeProperty(property);
    }
    panel.removeAttribute(MEASURED_ATTRIBUTE);
}

function openPanel(panel: HTMLElement, trigger: HTMLElement | null, deps: LayerDeps): void {
    if (deps.isPopoverOpen(panel)) {
        return;
    }
    try {
        popover(panel).showPopover(trigger ? { source: trigger } : undefined);
    } catch (error) {
        if (error instanceof TypeError) {
            popover(panel).showPopover();
        }
    }
}

function closePanel(panel: HTMLElement, deps: LayerDeps): void {
    if (deps.isPopoverOpen(panel)) {
        popover(panel).hidePopover();
    }
}

function bindHover(item: HTMLElement, deps: LayerDeps, signal: AbortSignal): void {
    const panel = item.querySelector<HTMLElement>(PANEL);
    const trigger = item.querySelector<HTMLElement>(TRIGGER);
    if (!panel || !trigger) {
        return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = (action: () => void, delay: number): void => {
        clearTimeout(timer);
        timer = setTimeout(action, delay);
    };
    item.addEventListener(
        "pointerenter",
        (event) => {
            if (event.pointerType !== "mouse" || !deps.canHover()) {
                return;
            }
            settle(() => openPanel(panel, trigger, deps), HOVER_OPEN_DELAY);
        },
        { signal },
    );
    item.addEventListener(
        "pointerleave",
        (event) => {
            if (event.pointerType !== "mouse") {
                return;
            }
            settle(() => closePanel(panel, deps), HOVER_CLOSE_DELAY);
        },
        { signal },
    );
    signal.addEventListener("abort", () => clearTimeout(timer));
}

type InvokerToggleEvent = ToggleEvent & { readonly source?: Element | null };

const isOpening = (event: Event): event is InvokerToggleEvent => "newState" in event && event.newState === "open";

function bindPlacement(root: Document, deps: LayerDeps, signal: AbortSignal): void {
    root.addEventListener(
        "beforetoggle",
        (event) => {
            const panel = event.target as HTMLElement | null;
            if (!panel?.matches?.(PANEL)) {
                return;
            }
            if (!isOpening(event)) {
                clearPlacement(panel);
                return;
            }
            const source = event.source instanceof HTMLElement ? event.source : null;
            const trigger = source ?? triggerFor(panel, root);
            const anchored =
                deps.supportsPositionArea() && (source !== null || deps.supportsInvokerSource());
            if (trigger && !anchored) {
                placePanel(panel, trigger, deps);
            }
        },
        { capture: true, signal },
    );
}

function closeMeasuredPanels(root: Document, deps: LayerDeps): void {
    for (const panel of root.querySelectorAll<HTMLElement>(`${PANEL}[${MEASURED_ATTRIBUTE}]`)) {
        closePanel(panel, deps);
    }
}

function bindDialog(dialog: HTMLDialogElement, deps: LayerDeps, signal: AbortSignal): void {
    let locked = false;
    const sync = (): void => {
        if (dialog.open && !locked) {
            locked = true;
            deps.lock();
        } else if (!dialog.open && locked) {
            locked = false;
            deps.unlock();
        }
    };
    const observer = new MutationObserver(sync);
    observer.observe(dialog, { attributes: true, attributeFilter: ["open"] });
    signal.addEventListener("abort", () => observer.disconnect());
    dialog.addEventListener("close", sync, { signal });
    dialog.addEventListener(
        "click",
        (event) => {
            if (event.target === dialog) {
                dialog.close();
            }
        },
        { signal },
    );
    sync();
}

function dialogFor(control: HTMLElement, root: Document): HTMLDialogElement | null {
    const id = control.getAttribute("commandfor");

    return id ? (root.getElementById(id) as HTMLDialogElement | null) : null;
}

function bindDialogControls(root: Document, deps: LayerDeps, signal: AbortSignal): void {
    root.addEventListener(
        "click",
        (event) => {
            if (deps.supportsCommands()) {
                return;
            }
            const target = event.target as HTMLElement | null;
            const opener = target?.closest<HTMLElement>(DIALOG_OPEN);
            if (opener) {
                const dialog = dialogFor(opener, root);
                if (dialog && !dialog.open) {
                    dialog.showModal();
                }
                return;
            }
            const closer = target?.closest<HTMLElement>(DIALOG_CLOSE);
            if (closer) {
                dialogFor(closer, root)?.close();
            }
        },
        { signal },
    );
}

function bindAccordion(root: Document, signal: AbortSignal): void {
    root.addEventListener(
        "click",
        (event) => {
            const toggle = (event.target as HTMLElement | null)?.closest<HTMLElement>(
                ACCORDION_TOGGLE,
            );
            const regionId = toggle?.getAttribute("aria-controls");
            const region = regionId ? root.getElementById(regionId) : null;
            if (!toggle || !region) {
                return;
            }
            const expand = toggle.getAttribute("aria-expanded") !== "true";
            toggle.setAttribute("aria-expanded", String(expand));
            region.hidden = !expand;
        },
        { signal },
    );
}

export function closeAllLayers(root: Document, deps: LayerDeps): void {
    for (const panel of root.querySelectorAll<HTMLElement>(PANEL)) {
        closePanel(panel, deps);
    }
    for (const dialog of root.querySelectorAll<HTMLDialogElement>(DIALOG)) {
        if (dialog.open) {
            dialog.close();
        }
    }
}

export function bindHeaderLayers(root: Document, deps: LayerDeps): () => void {
    const controller = new AbortController();
    const { signal } = controller;
    root.querySelectorAll<HTMLElement>(HOVER_ITEM).forEach((item) => bindHover(item, deps, signal));
    root.querySelectorAll<HTMLDialogElement>(DIALOG).forEach((dialog) =>
        bindDialog(dialog, deps, signal),
    );
    bindPlacement(root, deps, signal);
    bindDialogControls(root, deps, signal);
    bindAccordion(root, signal);
    deps.onDesktop(() => {
        if (signal.aborted) {
            return;
        }
        for (const dialog of root.querySelectorAll<HTMLDialogElement>(DIALOG)) {
            if (dialog.open) {
                dialog.close();
            }
        }
    });
    root.defaultView?.addEventListener("pagehide", () => closeAllLayers(root, deps), { signal });
    root.defaultView?.addEventListener("resize", () => closeMeasuredPanels(root, deps), { signal });
    root.addEventListener(
        "scroll",
        (event) => {
            if (!(event.target as Element | null)?.closest?.(PANEL)) {
                closeMeasuredPanels(root, deps);
            }
        },
        { passive: true, capture: true, signal },
    );

    return () => controller.abort();
}

export const unbindDocument: () => void =
    typeof document === "undefined" ? () => undefined : bindHeaderLayers(document, browserDeps);
