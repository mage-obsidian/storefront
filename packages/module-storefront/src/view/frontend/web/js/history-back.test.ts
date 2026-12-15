// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bindHistoryBack } from "./history-back.ts";

beforeEach(() => {
    document.body.innerHTML = "";
});

describe("history-back", () => {
    it("prevents default navigation and calls history.back() on [data-history-back] anchors", () => {
        const backSpy = vi.spyOn(window.history, "back").mockImplementation(() => {});
        bindHistoryBack(document, window.history);
        document.body.innerHTML = '<ul><li><a href="#" data-history-back><span>Go back</span></a> to the previous page.</li></ul>';

        const span = document.querySelector("a[data-history-back] span") as HTMLElement;
        const event = new MouseEvent("click", { bubbles: true, cancelable: true });
        span.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(true);
        expect(backSpy).toHaveBeenCalledTimes(1);
        backSpy.mockRestore();
    });

    it("leaves ordinary links untouched", () => {
        const backSpy = vi.spyOn(window.history, "back").mockImplementation(() => {});
        bindHistoryBack(document, window.history);
        document.body.innerHTML = '<a href="/home">Store home</a>';

        const anchor = document.querySelector("a") as HTMLElement;
        const event = new MouseEvent("click", { bubbles: true, cancelable: true });
        anchor.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(false);
        expect(backSpy).not.toHaveBeenCalled();
        backSpy.mockRestore();
    });
});
