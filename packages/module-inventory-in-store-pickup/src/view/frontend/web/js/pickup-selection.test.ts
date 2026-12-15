// This file is part of the MageObsidian - InventoryInStorePickup project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearSelection, loadSelection, saveSelection, STORAGE_PREFIX } from "./pickup-selection.ts";
import type { PickupLocation } from "./pickup-locations.ts";

const AUSTIN: PickupLocation = { pickup_location_code: "austin", name: "Austin Studio", city: "Austin" };
const HOUSTON: PickupLocation = { pickup_location_code: "houston", name: "Houston Depot", city: "Houston" };

beforeEach(() => {
    sessionStorage.clear();
});

describe("pickup selection", () => {
    it("remembers the location chosen for a cart", () => {
        saveSelection("cart-1", AUSTIN);

        expect(sessionStorage.getItem(`${STORAGE_PREFIX}cart-1`)).toBe(JSON.stringify(AUSTIN));
        expect(loadSelection("cart-1")).toEqual(AUSTIN);
    });

    it("keeps the latest choice for the same cart", () => {
        saveSelection("cart-1", AUSTIN);
        saveSelection("cart-1", HOUSTON);

        expect(loadSelection("cart-1")).toEqual(HOUSTON);
    });

    it("forgets what another cart chose as soon as a new cart is saved", () => {
        saveSelection("cart-1", AUSTIN);
        saveSelection("cart-2", HOUSTON);

        expect(sessionStorage.getItem(`${STORAGE_PREFIX}cart-1`)).toBeNull();
        expect(loadSelection("cart-2")).toEqual(HOUSTON);
    });

    it("never hands a cart the location chosen on another one", () => {
        saveSelection("cart-1", AUSTIN);

        expect(loadSelection("cart-2")).toBeNull();
        expect(sessionStorage.getItem(`${STORAGE_PREFIX}cart-1`)).toBeNull();
    });

    it("leaves unrelated storage alone", () => {
        sessionStorage.setItem("other", "keep");
        saveSelection("cart-1", AUSTIN);
        saveSelection("cart-2", HOUSTON);

        expect(sessionStorage.getItem("other")).toBe("keep");
    });

    it("clears the choice of the cart", () => {
        saveSelection("cart-1", AUSTIN);

        clearSelection("cart-1");

        expect(loadSelection("cart-1")).toBeNull();
    });

    it("does nothing without a cart to scope to", () => {
        saveSelection("", AUSTIN);
        clearSelection("");

        expect(sessionStorage.length).toBe(0);
        expect(loadSelection("")).toBeNull();
    });

    it("drops an entry that is not a location", () => {
        for (const raw of ["not json", "null", "[]", '{"name":"x"}', '{"pickup_location_code":"","name":"x"}']) {
            sessionStorage.setItem(`${STORAGE_PREFIX}cart-1`, raw);

            expect(loadSelection("cart-1")).toBeNull();
        }
    });

    it("copes with a storage that is not there", () => {
        expect(loadSelection("cart-1", null)).toBeNull();
        expect(() => saveSelection("cart-1", AUSTIN, null)).not.toThrow();
        expect(() => clearSelection("cart-1", null)).not.toThrow();
    });

    it("copes with a storage that refuses to answer", () => {
        const refusing = {
            length: 0,
            key: () => null,
            getItem: vi.fn(() => {
                throw new Error("denied");
            }),
            setItem: vi.fn(() => {
                throw new Error("quota");
            }),
            removeItem: vi.fn(() => {
                throw new Error("denied");
            }),
        } as unknown as Storage;

        expect(loadSelection("cart-1", refusing)).toBeNull();
        expect(() => saveSelection("cart-1", AUSTIN, refusing)).not.toThrow();
        expect(() => clearSelection("cart-1", refusing)).not.toThrow();
    });
});
