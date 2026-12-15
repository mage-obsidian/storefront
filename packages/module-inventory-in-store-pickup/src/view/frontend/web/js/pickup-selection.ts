// This file is part of the MageObsidian - InventoryInStorePickup project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import type { PickupLocation } from "MageObsidian_InventoryInStorePickup::js/pickup-locations";

export const STORAGE_PREFIX = "obsidian:pickup:";

function storageKey(cartKey: string): string {
    return `${STORAGE_PREFIX}${cartKey}`;
}

function defaultStorage(): Storage | null {
    try {
        return typeof sessionStorage === "undefined" ? null : sessionStorage;
    } catch {
        return null;
    }
}

function purgeOtherCarts(storage: Storage, cartKey: string): void {
    const own = storageKey(cartKey);
    const stale: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (key !== null && key.startsWith(STORAGE_PREFIX) && key !== own) {
            stale.push(key);
        }
    }
    stale.forEach((key) => storage.removeItem(key));
}

function isLocation(value: unknown): value is PickupLocation {
    const candidate = value as Partial<PickupLocation> | null;
    return (
        candidate !== null &&
        typeof candidate === "object" &&
        typeof candidate.pickup_location_code === "string" &&
        candidate.pickup_location_code !== "" &&
        typeof candidate.name === "string"
    );
}

export function loadSelection(cartKey: string, storage: Storage | null = defaultStorage()): PickupLocation | null {
    if (storage === null || cartKey === "") {
        return null;
    }
    try {
        purgeOtherCarts(storage, cartKey);
        const raw = storage.getItem(storageKey(cartKey));
        if (raw === null) {
            return null;
        }
        const parsed: unknown = JSON.parse(raw);
        if (isLocation(parsed)) {
            return parsed;
        }
        storage.removeItem(storageKey(cartKey));
        return null;
    } catch {
        return null;
    }
}

export function saveSelection(
    cartKey: string,
    location: PickupLocation,
    storage: Storage | null = defaultStorage(),
): void {
    if (storage === null || cartKey === "") {
        return;
    }
    try {
        purgeOtherCarts(storage, cartKey);
        storage.setItem(storageKey(cartKey), JSON.stringify(location));
    } catch {
        return;
    }
}

export function clearSelection(cartKey: string, storage: Storage | null = defaultStorage()): void {
    if (storage === null || cartKey === "") {
        return;
    }
    try {
        storage.removeItem(storageKey(cartKey));
    } catch {
        return;
    }
}
