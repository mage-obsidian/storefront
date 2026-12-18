// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PRIVATE_SECTION, SECTION_STORAGE_KEY, evictPrivateSection } from "./private-section.ts";

describe("evictPrivateSection", () => {
    beforeEach(() => {
        sessionStorage.clear();
    });

    afterEach(() => {
        sessionStorage.clear();
    });

    it("drops the checkout section and keeps the other sections of the tab", () => {
        sessionStorage.setItem(
            SECTION_STORAGE_KEY,
            JSON.stringify({ [PRIVATE_SECTION]: { maskedCartId: "mask42" }, cart: { summary_count: 2 } }),
        );

        evictPrivateSection();

        expect(JSON.parse(sessionStorage.getItem(SECTION_STORAGE_KEY) ?? "{}")).toEqual({ cart: { summary_count: 2 } });
    });

    it("removes the whole entry when the checkout section was the only one", () => {
        sessionStorage.setItem(SECTION_STORAGE_KEY, JSON.stringify({ [PRIVATE_SECTION]: { customerEmail: "a@b.test" } }));

        evictPrivateSection();

        expect(sessionStorage.getItem(SECTION_STORAGE_KEY)).toBeNull();
    });

    it("removes an entry that is not a section map", () => {
        sessionStorage.setItem(SECTION_STORAGE_KEY, JSON.stringify(["mask42"]));

        evictPrivateSection();

        expect(sessionStorage.getItem(SECTION_STORAGE_KEY)).toBeNull();
    });

    it("does nothing when the tab holds no sections", () => {
        expect(() => evictPrivateSection()).not.toThrow();
        expect(sessionStorage.getItem(SECTION_STORAGE_KEY)).toBeNull();
    });

    it("tolerates an unreadable entry", () => {
        sessionStorage.setItem(SECTION_STORAGE_KEY, "{not json");

        expect(() => evictPrivateSection()).not.toThrow();
    });
});
