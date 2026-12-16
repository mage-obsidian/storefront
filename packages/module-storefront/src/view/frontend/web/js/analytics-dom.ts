// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { store } from "mage-obsidian/runtime/store.ts";
import events from "MageObsidian_ModernFrontend::js/events";
import { int, list, num, shape, text, type Decoded, type Decoder } from "MageObsidian_ModernFrontend::js/payload";
import { emitAnalytics, type AnalyticsItem } from "MageObsidian_Storefront::js/analytics-events";
import { whenActivated } from "MageObsidian_Storefront::js/prerender";

const listDecoder = shape({
    listId: text(""),
    listName: text(""),
    currency: text(""),
    promotionId: text(""),
    promotionName: text(""),
    creativeName: text(""),
    creativeSlot: text(""),
});

const itemDecoder = shape({
    id: text(""),
    sku: text(""),
    name: text(""),
    price: num(0),
    quantity: num(1),
    category: text(""),
    variant: text(""),
    index: int(null),
    discount: num(null),
    currency: text(""),
    promotionId: text(""),
    promotionName: text(""),
    creativeName: text(""),
    creativeSlot: text(""),
});

const purchaseDecoder = shape({
    transactionId: text(""),
    transaction_id: text(""),
    currency: text(""),
    value: num(0),
    tax: num(0),
    shipping: num(0),
    coupon: text(""),
    items: list(itemDecoder),
});

type RawListPayload = NonNullable<Decoded<typeof listDecoder>>;
type RawItemPayload = NonNullable<Decoded<typeof itemDecoder>>;

const LIST_SELECTOR = "[data-analytics-list]";
const ITEM_SELECTOR = "[data-analytics-item]";
const CARD_ACTION_SELECTOR =
    '[data-wishlist-action], [data-compare-action], button[type="submit"], form[data-buy-form] button';
const PURCHASE_SELECTOR = 'script[type="application/json"][data-analytics-purchase]';

let seenContainers = new WeakSet<Element>();
let seenPurchaseBlocks = new WeakSet<Element>();
const emittedTransactions = new Set<string>();
const boundDocuments = new WeakMap<Document, () => void>();

function parsePayload<T>(raw: string | null | undefined, decoder: Decoder<T>): T | null {
    if (typeof raw !== "string" || raw.trim() === "") {
        return null;
    }
    try {
        return decoder(JSON.parse(raw));
    } catch {
        return null;
    }
}

function isPromotionList(payload: RawListPayload): boolean {
    return payload.promotionId !== "" || payload.promotionName !== "";
}

function isPromotionItem(payload: RawItemPayload): boolean {
    return payload.promotionId !== "" || payload.promotionName !== "";
}

function toAnalyticsItem(raw: RawItemPayload, fallbackIndex?: number): AnalyticsItem | null {
    if (raw.id === "" && raw.sku === "" && raw.name === "") {
        return null;
    }
    const resolvedIndex = raw.index ?? fallbackIndex;
    const item: AnalyticsItem = {
        id: raw.id || raw.sku,
        sku: raw.sku || raw.id,
        name: raw.name,
        price: raw.price,
        quantity: raw.quantity > 0 ? raw.quantity : 1,
    };
    if (raw.category !== "") {
        item.category = raw.category;
    }
    if (raw.variant !== "") {
        item.variant = raw.variant;
    }
    if (typeof resolvedIndex === "number" && resolvedIndex >= 0) {
        item.index = resolvedIndex;
    }
    if (raw.discount !== null) {
        item.discount = raw.discount;
    }
    return item;
}

function observeVisibleOnce(element: Element, onVisible: () => void, view: Window): void {
    const ObserverCtor = (view as Window & { IntersectionObserver?: typeof IntersectionObserver })
        .IntersectionObserver;
    if (typeof ObserverCtor !== "function") {
        onVisible();
        return;
    }
    const observer = new ObserverCtor((entries) => {
        for (const entry of entries) {
            if (entry.isIntersecting) {
                observer.unobserve(entry.target);
                onVisible();
            }
        }
    });
    observer.observe(element);
}

function collectElements(root: ParentNode, selector: string): Element[] {
    const elements: Element[] = [];
    if ("matches" in root && typeof (root as Element).matches === "function" && (root as Element).matches(selector)) {
        elements.push(root as Element);
    }
    if (typeof root.querySelectorAll === "function") {
        for (const node of Array.from(root.querySelectorAll(selector))) {
            elements.push(node);
        }
    }
    return elements;
}

function collectChildProductItems(container: Element): AnalyticsItem[] {
    const items: AnalyticsItem[] = [];
    const nodes = Array.from(container.querySelectorAll(ITEM_SELECTOR));
    nodes.forEach((node, index) => {
        const parsed = parsePayload(node.getAttribute("data-analytics-item"), itemDecoder);
        if (!parsed) {
            return;
        }
        const item = toAnalyticsItem(parsed, index);
        if (item) {
            items.push(item);
        }
    });
    return items;
}

function emitContainerImpression(container: Element, listPayload: RawListPayload): void {
    const items = collectChildProductItems(container);

    if (isPromotionList(listPayload)) {
        void emitAnalytics("analytics:view_promotion", {
            ...(listPayload.promotionId !== "" ? { promotionId: listPayload.promotionId } : {}),
            ...(listPayload.promotionName !== "" ? { promotionName: listPayload.promotionName } : {}),
            ...(listPayload.creativeName !== "" ? { creativeName: listPayload.creativeName } : {}),
            ...(listPayload.creativeSlot !== "" ? { creativeSlot: listPayload.creativeSlot } : {}),
            ...(items.length > 0 ? { items } : {}),
        });
        return;
    }

    const currency = listPayload.currency || store()?.currency.code || "";
    if (currency === "" || items.length === 0) {
        return;
    }

    void emitAnalytics("analytics:view_item_list", {
        currency,
        ...(listPayload.listId !== "" ? { listId: listPayload.listId } : {}),
        ...(listPayload.listName !== "" ? { listName: listPayload.listName } : {}),
        items,
    });
}

function scanContainers(root: ParentNode, view: Window): void {
    for (const container of collectElements(root, LIST_SELECTOR)) {
        if (seenContainers.has(container)) {
            continue;
        }
        const parsed = parsePayload(container.getAttribute("data-analytics-list"), listDecoder);
        if (!parsed) {
            continue;
        }
        seenContainers.add(container);
        observeVisibleOnce(container, () => emitContainerImpression(container, parsed), view);
    }

    for (const itemNode of collectElements(root, ITEM_SELECTOR)) {
        if (seenContainers.has(itemNode)) {
            continue;
        }
        const parsedItem = parsePayload(itemNode.getAttribute("data-analytics-item"), itemDecoder);
        if (!parsedItem || !isPromotionItem(parsedItem)) {
            continue;
        }
        const parentList = itemNode.closest(LIST_SELECTOR);
        const parentListData = parentList
            ? parsePayload(parentList.getAttribute("data-analytics-list"), listDecoder)
            : null;
        if (parentListData && isPromotionList(parentListData)) {
            continue;
        }
        seenContainers.add(itemNode);
        observeVisibleOnce(
            itemNode,
            () => {
                const singleItem = toAnalyticsItem(parsedItem);
                void emitAnalytics("analytics:view_promotion", {
                    ...(parsedItem.promotionId !== "" ? { promotionId: parsedItem.promotionId } : {}),
                    ...(parsedItem.promotionName !== "" ? { promotionName: parsedItem.promotionName } : {}),
                    ...(parsedItem.creativeName !== "" ? { creativeName: parsedItem.creativeName } : {}),
                    ...(parsedItem.creativeSlot !== "" ? { creativeSlot: parsedItem.creativeSlot } : {}),
                    ...(singleItem ? { items: [singleItem] } : {}),
                });
            },
            view,
        );
    }
}

function scanPurchases(root: ParentNode): void {
    for (const script of collectElements(root, PURCHASE_SELECTOR)) {
        if (seenPurchaseBlocks.has(script)) {
            continue;
        }
        const parsed = parsePayload(script.textContent, purchaseDecoder);
        if (!parsed) {
            continue;
        }
        seenPurchaseBlocks.add(script);
        const transactionId = parsed.transactionId || parsed.transaction_id;
        const currency = parsed.currency || store()?.currency.code || "";
        if (transactionId === "" || currency === "" || emittedTransactions.has(transactionId)) {
            continue;
        }
        emittedTransactions.add(transactionId);
        const items: AnalyticsItem[] = [];
        parsed.items.forEach((rawItem, index) => {
            const converted = toAnalyticsItem(rawItem, index);
            if (converted) {
                items.push(converted);
            }
        });
        void emitAnalytics("analytics:purchase", {
            transactionId,
            currency,
            value: parsed.value,
            tax: parsed.tax,
            shipping: parsed.shipping,
            ...(parsed.coupon !== "" ? { coupon: parsed.coupon } : {}),
            items,
        });
    }
}

function handleDocumentClick(event: Event): void {
    const target = event.target;
    if (!target || typeof (target as Element).closest !== "function") {
        return;
    }
    const itemNode = (target as Element).closest(ITEM_SELECTOR);
    if (!itemNode) {
        return;
    }
    const cardAction = (target as Element).closest(CARD_ACTION_SELECTOR);
    if (cardAction && itemNode.contains(cardAction)) {
        return;
    }
    const parsedItem = parsePayload(itemNode.getAttribute("data-analytics-item"), itemDecoder);
    if (!parsedItem) {
        return;
    }

    const listNode = itemNode.closest(LIST_SELECTOR);
    const parsedList = listNode
        ? parsePayload(listNode.getAttribute("data-analytics-list"), listDecoder)
        : null;

    if (isPromotionItem(parsedItem) || (parsedList && isPromotionList(parsedList))) {
        const promotionId = parsedItem.promotionId || parsedList?.promotionId || "";
        const promotionName = parsedItem.promotionName || parsedList?.promotionName || "";
        const creativeName = parsedItem.creativeName || parsedList?.creativeName || "";
        const creativeSlot = parsedItem.creativeSlot || parsedList?.creativeSlot || "";
        const linkedProduct = toAnalyticsItem(parsedItem);
        void emitAnalytics("analytics:select_promotion", {
            ...(promotionId !== "" ? { promotionId } : {}),
            ...(promotionName !== "" ? { promotionName } : {}),
            ...(creativeName !== "" ? { creativeName } : {}),
            ...(creativeSlot !== "" ? { creativeSlot } : {}),
            ...(linkedProduct ? { items: [linkedProduct] } : {}),
        });
        return;
    }

    const positionInList = listNode
        ? Array.from(listNode.querySelectorAll(ITEM_SELECTOR)).indexOf(itemNode)
        : undefined;
    const item = toAnalyticsItem(
        parsedItem,
        positionInList !== undefined && positionInList >= 0 ? positionInList : undefined,
    );
    if (!item) {
        return;
    }
    const currency = parsedItem.currency || parsedList?.currency || store()?.currency.code || "";
    if (currency === "") {
        return;
    }

    void emitAnalytics("analytics:select_item", {
        currency,
        ...(parsedList && parsedList.listId !== "" ? { listId: parsedList.listId } : {}),
        ...(parsedList && parsedList.listName !== "" ? { listName: parsedList.listName } : {}),
        item,
    });
}

export function scanAnalyticsDom(
    root: ParentNode = document,
    view: Window = typeof window !== "undefined" ? window : (globalThis as unknown as Window),
): void {
    scanPurchases(root);
    scanContainers(root, view);
}

export function bindAnalyticsDom(
    root: ParentNode = document,
    doc: Document = document,
    view: Window = doc.defaultView ?? window,
): () => void {
    const existing = boundDocuments.get(doc);
    if (existing) {
        scanAnalyticsDom(root, view);
        return existing;
    }

    doc.addEventListener("click", handleDocumentClick);
    const unobserveListing = events.observe("listing_navigate_after", () => {
        scanAnalyticsDom(doc, view);
    });

    scanAnalyticsDom(root, view);

    const unbind = (): void => {
        doc.removeEventListener("click", handleDocumentClick);
        try {
            unobserveListing();
        } catch {}
        boundDocuments.delete(doc);
    };
    boundDocuments.set(doc, unbind);
    return unbind;
}

export function resetAnalyticsDom(doc: Document | undefined = typeof document !== "undefined" ? document : undefined): void {
    if (doc) {
        boundDocuments.get(doc)?.();
    }
    seenContainers = new WeakSet<Element>();
    seenPurchaseBlocks = new WeakSet<Element>();
    emittedTransactions.clear();
}

export function startAnalyticsDom(doc: Document = document): void {
    whenActivated(() => {
        if (doc.readyState === "loading") {
            doc.addEventListener("DOMContentLoaded", () => {
                bindAnalyticsDom(doc);
            });
        } else {
            bindAnalyticsDom(doc);
        }
    }, doc);
}

if (typeof document !== "undefined") {
    startAnalyticsDom(document);
}
