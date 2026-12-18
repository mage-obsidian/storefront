// This file is part of the MageObsidian - Catalog project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect } from "vitest";

describe("test environment", () => {
    it("never loads the page behind an iframe src", () => {
        expect(window.happyDOM?.settings.disableIframePageLoading).toBe(true);
    });
});
