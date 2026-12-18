// This file is part of the MageObsidian - CloudflareTurnstile project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    bindReCaptchaFields,
    mountReCaptcha,
    resetReCaptchaModule,
    resetToken,
    tokenFor,
} from "MageObsidian_Storefront::js/recaptcha";
import { createCheckoutApi } from "../../../../../../module-checkout/src/view/frontend/web/js/useCheckoutApi.ts";
import {
    ACTION_MAX_LENGTH,
    PROVIDER,
    RESPONSE_FIELD,
    actionFor,
    loadTurnstileApi,
    registerTurnstileProvider,
    resetTurnstileModule,
    type TurnstileApi,
} from "./turnstile.ts";

interface Rendered {
    element: HTMLElement;
    parameters: Parameters<TurnstileApi["render"]>[1];
    widgetId: string;
}

type Holder = Record<string, unknown> & { turnstile?: TurnstileApi };

const holder = (): Holder => globalThis as unknown as Holder;

const settings = (over: Record<string, unknown> = {}): string =>
    JSON.stringify({
        formKey: "customer_login",
        sitekey: "0x4AAAAAAA",
        size: "normal",
        theme: "auto",
        badge: "",
        lang: "es",
        invisible: false,
        provider: PROVIDER,
        ...over,
    });

const slot = (attribute = settings()): HTMLElement => {
    document.body.innerHTML = `
        <form action="/login" method="post">
            <div class="field-recaptcha" data-recaptcha='${attribute}'></div>
        </form>`;
    return document.querySelector(".field-recaptcha") as HTMLElement;
};

const stubTurnstile = (): {
    api: TurnstileApi;
    rendered: Rendered[];
    resets: string[];
    executed: string[];
    solve: (index: number, token: string) => void;
    expire: (index: number) => void;
} => {
    const rendered: Rendered[] = [];
    const resets: string[] = [];
    const executed: string[] = [];
    const tokens = new Map<string, string>();

    const api: TurnstileApi = {
        render(element, parameters) {
            const widgetId = `cf-widget-${rendered.length}`;
            rendered.push({ element, parameters, widgetId });
            const field = document.createElement("input");
            field.type = "hidden";
            field.name = parameters["response-field-name"];
            element.closest("form")?.appendChild(field);
            return widgetId;
        },
        execute(widgetId) {
            executed.push(widgetId);
        },
        reset(widgetId) {
            resets.push(widgetId);
            tokens.delete(widgetId);
        },
        getResponse(widgetId) {
            return tokens.get(widgetId);
        },
    };

    holder().turnstile = api;

    return {
        api,
        rendered,
        resets,
        executed,
        solve(index, token) {
            const { widgetId, parameters, element } = rendered[index];
            tokens.set(widgetId, token);
            const field = element.closest("form")?.querySelector<HTMLInputElement>(`[name="${parameters["response-field-name"]}"]`);
            if (field) {
                field.value = token;
            }
            parameters.callback?.(token);
        },
        expire(index) {
            const { widgetId, parameters } = rendered[index];
            tokens.delete(widgetId);
            parameters["expired-callback"]?.();
        },
    };
};

beforeEach(() => {
    document.body.innerHTML = "";
    document.head.querySelectorAll("script").forEach((script) => script.remove());
    resetReCaptchaModule();
    resetTurnstileModule();
    registerTurnstileProvider();
    delete holder().turnstile;
    delete holder().mageObsidianTurnstileReady;
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("actionFor", () => {
    it("keeps the form keys Magento defines", () => {
        expect(actionFor("customer_login")).toBe("customer_login");
        expect(actionFor("place_order")).toBe("place_order");
    });

    it("replaces what Cloudflare does not accept in an action", () => {
        expect(actionFor("my form/v2")).toBe("my-form-v2");
    });

    it("stays within the length Cloudflare accepts, as the server half does", () => {
        expect(ACTION_MAX_LENGTH).toBe(32);
        expect(actionFor("a".repeat(40))).toHaveLength(32);
    });
});

describe("loadTurnstileApi", () => {
    it("injects Cloudflare's script once, explicitly rendered, and resolves when it announces itself", async () => {
        const pending = loadTurnstileApi();
        const script = document.head.querySelector("script") as HTMLScriptElement;

        expect(script.src).toBe(
            "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=mageObsidianTurnstileReady",
        );
        expect(script.async).toBe(true);

        const { api } = stubTurnstile();
        (holder().mageObsidianTurnstileReady as () => void)();

        await expect(pending).resolves.toBe(api);
        void loadTurnstileApi();
        expect(document.head.querySelectorAll("script")).toHaveLength(1);
    });

    it("resolves straight away when the API is already on the page", async () => {
        const { api } = stubTurnstile();

        await expect(loadTurnstileApi()).resolves.toBe(api);
        expect(document.head.querySelector("script")).toBeNull();
    });

    it("rejects when the script announces itself without a renderer", async () => {
        const pending = loadTurnstileApi();

        (holder().mageObsidianTurnstileReady as () => void)();

        await expect(pending).rejects.toThrow("loaded without a renderer");
    });

    it("rejects when the script cannot be reached, and tries again on the next ask", async () => {
        const pending = loadTurnstileApi();
        (document.head.querySelector("script") as HTMLScriptElement).dispatchEvent(new Event("error"));

        await expect(pending).rejects.toThrow("could not be reached");

        void loadTurnstileApi().catch(() => undefined);
        expect(document.head.querySelectorAll("script")).toHaveLength(2);
    });
});

describe("the Turnstile provider", () => {
    it("does not touch the network until a form that carries a Turnstile widget asks for it", async () => {
        expect(document.head.querySelector("script")).toBeNull();

        const mounting = mountReCaptcha(slot());
        await Promise.resolve();
        await Promise.resolve();

        expect(document.head.querySelectorAll("script")).toHaveLength(1);
        stubTurnstile();
        (holder().mageObsidianTurnstileReady as () => void)();
        await mounting;
    });

    it("never loads Google's script for a Turnstile slot", async () => {
        stubTurnstile();

        await mountReCaptcha(slot());

        expect(document.head.querySelector('script[src*="google.com"]')).toBeNull();
    });

    it("renders explicitly with what the store configured", async () => {
        const { rendered } = stubTurnstile();
        const element = slot(settings({ theme: "dark", size: "compact", lang: "pt-br" }));

        await mountReCaptcha(element);

        expect(rendered).toHaveLength(1);
        expect(rendered[0].element).toBe(element);
        expect(rendered[0].parameters).toMatchObject({
            sitekey: "0x4AAAAAAA",
            theme: "dark",
            size: "compact",
            language: "pt-br",
        });
    });

    it("tells Cloudflare which form the widget protects, so the server can check it", async () => {
        const { rendered } = stubTurnstile();
        const element = slot(settings({ formKey: "customer_forgot_password" }));

        await mountReCaptcha(element);

        expect(rendered[0].parameters.action).toBe("customer_forgot_password");
        expect(element.getAttribute("data-action")).toBe("customer_forgot_password");
    });

    it("gives each form its own action", async () => {
        const { rendered } = stubTurnstile();

        await mountReCaptcha(slot(settings({ formKey: "customer_login" })));
        await mountReCaptcha(slot(settings({ formKey: "contact" })));

        expect(rendered.map((widget) => widget.parameters.action)).toEqual(["customer_login", "contact"]);
    });

    it("leaves the language to the browser when the store set none", async () => {
        const { rendered } = stubTurnstile();

        await mountReCaptcha(slot(settings({ lang: "" })));

        expect(rendered[0].parameters).not.toHaveProperty("language");
    });

    it("falls back to the automatic theme and the normal size for values Turnstile does not know", async () => {
        const { rendered } = stubTurnstile();

        await mountReCaptcha(slot(settings({ theme: "neon", size: "invisible", invisible: true })));

        expect(rendered[0].parameters.theme).toBe("auto");
        expect(rendered[0].parameters.size).toBe("normal");
    });

    it("names the response field the way Magento's own captcha handlers read it", async () => {
        const { rendered } = stubTurnstile();

        await mountReCaptcha(slot());

        expect(RESPONSE_FIELD).toBe("g-recaptcha-response");
        expect(rendered[0].parameters["response-field-name"]).toBe("g-recaptcha-response");
    });

    it("asks Turnstile to refresh a token that expired", async () => {
        const { rendered } = stubTurnstile();

        await mountReCaptcha(slot());

        expect(rendered[0].parameters["refresh-expired"]).toBe("auto");
    });

    it("keeps one widget per form however often it is asked", async () => {
        const { rendered } = stubTurnstile();
        const element = slot();

        await mountReCaptcha(element);
        await mountReCaptcha(element);

        expect(rendered).toHaveLength(1);
    });
});

describe("the token a Turnstile widget produces", () => {
    it("is what the form's token request answers once the shopper has passed", async () => {
        const turnstile = stubTurnstile();
        await mountReCaptcha(slot());
        turnstile.solve(0, "cf-token");

        await expect(tokenFor("customer_login")).resolves.toBe("cf-token");
    });

    it("is empty until the challenge is passed, never a stale value", async () => {
        const turnstile = stubTurnstile();
        await mountReCaptcha(slot());
        turnstile.solve(0, "cf-token");
        turnstile.expire(0);

        await expect(tokenFor("customer_login")).resolves.toBe("");
    });

    it("is null for a form that carries no challenge", async () => {
        stubTurnstile();

        await expect(tokenFor("place_order")).resolves.toBeNull();
    });

    it("is asked for by running the challenge when the form is invisible", async () => {
        const turnstile = stubTurnstile();
        await mountReCaptcha(slot(settings({ invisible: true })));

        const waiting = tokenFor("customer_login");
        await vi.waitFor(() => expect(turnstile.executed).toEqual(["cf-widget-0"]));
        turnstile.solve(0, "cf-token");

        await expect(waiting).resolves.toBe("cf-token");
    });

    it("tells whoever waits for an invisible challenge that the token expired", async () => {
        const turnstile = stubTurnstile();
        await mountReCaptcha(slot(settings({ invisible: true })));

        const waiting = tokenFor("customer_login");
        await vi.waitFor(() => expect(turnstile.executed).toHaveLength(1));
        turnstile.expire(0);

        await expect(waiting).resolves.toBe("");
    });

    it("is discarded by a reset so a used token is never sent twice", async () => {
        const turnstile = stubTurnstile();
        await mountReCaptcha(slot());
        turnstile.solve(0, "cf-token");

        resetToken("customer_login");

        await vi.waitFor(() => expect(turnstile.resets).toEqual(["cf-widget-0"]));
        await expect(tokenFor("customer_login")).resolves.toBe("");
    });

    it("lands in the form field a native submit posts", async () => {
        const turnstile = stubTurnstile();
        const element = slot();
        await mountReCaptcha(element);

        turnstile.solve(0, "cf-token");

        const form = element.closest("form") as HTMLFormElement;
        expect(new FormData(form).get("g-recaptcha-response")).toBe("cf-token");
    });

    it("rides the header Magento's REST validator reads when the order is placed", async () => {
        const turnstile = stubTurnstile();
        await mountReCaptcha(slot(settings({ formKey: "place_order" })));
        turnstile.solve(0, "cf-token");
        const fetchMock = vi.fn(async () => new Response("123", { status: 200 }));
        vi.stubGlobal("fetch", fetchMock);

        await createCheckoutApi({ restBaseUrl: "/rest/V1/", maskedCartId: "abc" }).placeOrder(
            { paymentMethod: { method: "checkmo" } },
            (await tokenFor("place_order")) ?? "",
        );

        const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
        expect((init.headers as Record<string, string>)["X-ReCaptcha"]).toBe("cf-token");
    });
});

describe("a form guarded by a Turnstile widget", () => {
    it("blocks the submit until the challenge is passed, then lets it through", async () => {
        const turnstile = stubTurnstile();
        const element = slot();
        element.setAttribute("data-err-required", "Please verify that you are not a robot.");
        const form = element.closest("form") as HTMLFormElement;
        bindReCaptchaFields(document.body);
        await vi.waitFor(() => expect(turnstile.rendered).toHaveLength(1));

        const blocked = new Event("submit", { bubbles: true, cancelable: true });
        form.dispatchEvent(blocked);
        expect(blocked.defaultPrevented).toBe(true);
        expect(form.querySelector("[data-recaptcha-error]")?.textContent).toBe("Please verify that you are not a robot.");

        turnstile.solve(0, "cf-token");
        const allowed = new Event("submit", { bubbles: true, cancelable: true });
        form.dispatchEvent(allowed);
        expect(allowed.defaultPrevented).toBe(false);
    });
});
