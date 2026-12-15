// This file is part of the MageObsidian - GiftMessage project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useGiftMessage } from "./useGiftMessage.js";
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";

const BASE = "https://shop.test/rest/default/V1/";

function okFetch() {
    return vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(true) });
}

beforeEach(() => {
    vi.stubGlobal("fetch", okFetch());
});
afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function unreadableFailure(status) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
        ok: false,
        status,
        json: () => Promise.reject(new Error("not json")),
    }));
}

describe("useGiftMessage", () => {
    it("posts the order message to carts/mine for a logged-in shopper, XHR-flagged", async () => {
        const api = useGiftMessage({ restBaseUrl: BASE, isLoggedIn: true, maskedCartId: "" });

        await api.saveOrderMessage({ sender: "Jean", recipient: "Alex", message: "Hi" });

        const [url, init] = fetch.mock.calls[0];
        expect(url).toBe(`${BASE}carts/mine/gift-message`);
        expect(init.method).toBe("POST");
        expect(init.headers["X-Requested-With"]).toBe("XMLHttpRequest");
        expect(JSON.parse(init.body)).toEqual({ giftMessage: { sender: "Jean", recipient: "Alex", message: "Hi" } });
    });

    it("posts a per-item message to the item-scoped endpoint", async () => {
        const api = useGiftMessage({ restBaseUrl: BASE, isLoggedIn: true, maskedCartId: "" });

        await api.saveItemMessage(42, { sender: "Jean", recipient: "Mom", message: "For you" });

        expect(fetch.mock.calls[0][0]).toBe(`${BASE}carts/mine/gift-message/42`);
    });

    it("uses the guest cart path when not logged in", async () => {
        const api = useGiftMessage({ restBaseUrl: BASE, isLoggedIn: false, maskedCartId: "MASK123" });

        await api.saveOrderMessage({ sender: "", recipient: "", message: "" });

        expect(fetch.mock.calls[0][0]).toBe(`${BASE}guest-carts/MASK123/gift-message`);
    });

    it("throws Magento's message on a non-2xx response", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
            ok: false,
            status: 400,
            json: () => Promise.resolve({ message: "The %1 is invalid.", parameters: ["gift message"] }),
        }));
        const api = useGiftMessage({ restBaseUrl: BASE, isLoggedIn: true, maskedCartId: "" });

        await expect(api.saveOrderMessage({ sender: "", recipient: "", message: "x" }))
            .rejects.toThrow("The gift message is invalid.");
    });

    it("translates the status message of an unreadable failure", async () => {
        unreadableFailure(503);
        vi.spyOn(i18n, "$t").mockImplementation((phrase, ...args) => `[es] ${phrase} ${args.join(",")}`);
        const api = useGiftMessage({ restBaseUrl: BASE, isLoggedIn: true, maskedCartId: "" });

        await expect(api.saveOrderMessage({ sender: "", recipient: "", message: "x" }))
            .rejects.toThrow("[es] Gift message request failed (%1) 503");
    });

    it("falls back to the English status message without a dictionary", async () => {
        unreadableFailure(503);
        const api = useGiftMessage({ restBaseUrl: BASE, isLoggedIn: true, maskedCartId: "" });

        await expect(api.saveOrderMessage({ sender: "", recipient: "", message: "x" }))
            .rejects.toThrow("Gift message request failed (503)");
    });

    it("uses the label the theme passes for an unreadable failure", async () => {
        unreadableFailure(502);
        const api = useGiftMessage({
            restBaseUrl: BASE,
            isLoggedIn: true,
            maskedCartId: "",
            labels: { requestFailed: "No pudimos guardar el mensaje (%1)" },
        });

        await expect(api.saveItemMessage(1, { sender: "", recipient: "", message: "x" }))
            .rejects.toThrow("No pudimos guardar el mensaje (502)");
    });

    describe("extension attributes", () => {
        const logged = { restBaseUrl: BASE, isLoggedIn: true, maskedCartId: "" };
        const sentGiftMessage = (call = 0) => JSON.parse(fetch.mock.calls[call][1].body).giftMessage;

        it("sends the extension attributes the caller passes with the order message", async () => {
            const api = useGiftMessage(logged);

            await api.saveOrderMessage({
                sender: "Jean",
                recipient: "Alex",
                message: "Hi",
                extension_attributes: { wrapping_id: "7" },
            });

            expect(sentGiftMessage()).toEqual({
                sender: "Jean",
                recipient: "Alex",
                message: "Hi",
                extension_attributes: { wrapping_id: "7" },
            });
        });

        it("keeps the attributes of a saved order message when the next save sends only text", async () => {
            const api = useGiftMessage(logged);

            await api.saveOrderMessage({
                sender: "Jean",
                recipient: "Alex",
                message: "Hi",
                extension_attributes: { wrapping_id: "7" },
            });
            await api.saveOrderMessage({ sender: "Jean", recipient: "Alex", message: "Hello" });

            expect(sentGiftMessage(1)).toEqual({
                sender: "Jean",
                recipient: "Alex",
                message: "Hello",
                extension_attributes: { wrapping_id: "7" },
            });
        });

        it("keeps item attributes apart per item and apart from the order message", async () => {
            const api = useGiftMessage(logged);

            await api.saveItemMessage(1, {
                sender: "a",
                recipient: "b",
                message: "one",
                extension_attributes: { wrapping_id: "1" },
            });
            await api.saveItemMessage(2, {
                sender: "a",
                recipient: "b",
                message: "two",
                extension_attributes: { wrapping_id: "2" },
            });
            await api.saveItemMessage(1, { sender: "a", recipient: "b", message: "one again" });
            await api.saveOrderMessage({ sender: "a", recipient: "b", message: "order" });

            expect(sentGiftMessage(2).extension_attributes).toEqual({ wrapping_id: "1" });
            expect(sentGiftMessage(3)).not.toHaveProperty("extension_attributes");
        });

        it("seeds the attributes loaded with the saved messages", async () => {
            const api = useGiftMessage({
                ...logged,
                extensionAttributes: { order: { wrapping_id: "9" }, items: { "42": { wrapping_id: "3" } } },
            });

            await api.saveOrderMessage({ sender: "a", recipient: "b", message: "order" });
            await api.saveItemMessage(42, { sender: "a", recipient: "b", message: "item" });

            expect(sentGiftMessage(0).extension_attributes).toEqual({ wrapping_id: "9" });
            expect(sentGiftMessage(1).extension_attributes).toEqual({ wrapping_id: "3" });
        });

        it("lets the caller replace the preserved attributes explicitly", async () => {
            const api = useGiftMessage({ ...logged, extensionAttributes: { order: { wrapping_id: "9" } } });

            await api.saveOrderMessage({ sender: "a", recipient: "b", message: "x", extension_attributes: {} });
            await api.saveOrderMessage({ sender: "a", recipient: "b", message: "y" });

            expect(sentGiftMessage(0).extension_attributes).toEqual({});
            expect(sentGiftMessage(1).extension_attributes).toEqual({});
        });

        it("does not invent extension attributes when none were ever known", async () => {
            const api = useGiftMessage(logged);

            await api.saveOrderMessage({ sender: "a", recipient: "b", message: "x" });

            expect(sentGiftMessage()).toEqual({ sender: "a", recipient: "b", message: "x" });
        });

        it("does not remember attributes from a save that failed", async () => {
            const api = useGiftMessage(logged);
            unreadableFailure(500);

            await expect(
                api.saveOrderMessage({
                    sender: "a",
                    recipient: "b",
                    message: "x",
                    extension_attributes: { wrapping_id: "7" },
                }),
            ).rejects.toThrow();

            vi.stubGlobal("fetch", okFetch());
            await api.saveOrderMessage({ sender: "a", recipient: "b", message: "y" });

            expect(sentGiftMessage()).not.toHaveProperty("extension_attributes");
        });

        it("does not mutate the object the caller passed in", async () => {
            const api = useGiftMessage({ ...logged, extensionAttributes: { order: { wrapping_id: "9" } } });
            const data = { sender: "a", recipient: "b", message: "x" };

            await api.saveOrderMessage(data);

            expect(data).toEqual({ sender: "a", recipient: "b", message: "x" });
        });
    });
});
