// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    bindReCaptchaFields,
    loadReCaptchaApi,
    mountReCaptcha,
    mountReCaptchaFields,
    registerCaptchaProvider,
    resetReCaptchaModule,
    resetToken,
    tokenFor,
    type GReCaptcha,
} from "./recaptcha.ts";

interface Rendered {
    element: HTMLElement;
    parameters: Record<string, unknown>;
}

const settings = (over: Record<string, unknown> = {}): string =>
    JSON.stringify({
        formKey: "customer_login",
        sitekey: "site-key",
        size: "normal",
        theme: "light",
        badge: "",
        lang: "en",
        invisible: false,
        ...over,
    });

const render = (attribute = settings()): HTMLElement => {
    document.body.innerHTML = `
        <form action="/login" method="post">
            <div class="field-recaptcha" data-recaptcha='${attribute}'></div>
        </form>`;
    return document.querySelector(".field-recaptcha") as HTMLElement;
};

const stubApi = (): { api: GReCaptcha; rendered: Rendered[]; responses: Map<number, string> } => {
    const rendered: Rendered[] = [];
    const responses = new Map<number, string>();

    const api: GReCaptcha = {
        render(element, parameters) {
            rendered.push({ element, parameters: parameters as unknown as Record<string, unknown> });
            return rendered.length - 1;
        },
        execute(widgetId) {
            const callback = rendered[widgetId]?.parameters.callback as ((token: string) => void) | undefined;
            callback?.("token-from-execute");
        },
        reset(widgetId) {
            responses.delete(widgetId);
        },
        getResponse(widgetId) {
            return responses.get(widgetId) ?? "";
        },
    };

    (globalThis as unknown as { grecaptcha?: GReCaptcha }).grecaptcha = api;
    return { api, rendered, responses };
};

beforeEach(() => {
    document.body.innerHTML = "";
    document.head.querySelectorAll("script").forEach((script) => script.remove());
    resetReCaptchaModule();
    delete (globalThis as unknown as { grecaptcha?: GReCaptcha }).grecaptcha;
});

describe("loadReCaptchaApi", () => {
    // The vendor's API is what renders the widget; nothing here can be verified
    // without it, so the script has to be injected rather than assumed present.
    it("injects the vendor script once and resolves when it announces itself", async () => {
        const pending = loadReCaptchaApi("es");
        const script = document.head.querySelector("script") as HTMLScriptElement;

        expect(script.src).toContain("render=explicit");
        expect(script.src).toContain("hl=es");

        stubApi();
        (globalThis as unknown as Record<string, () => void>).mageObsidianReCaptchaReady();

        await expect(pending).resolves.toBeDefined();
        void loadReCaptchaApi("es");
        expect(document.head.querySelectorAll("script")).toHaveLength(1);
    });

    it("resolves straight away when the API is already on the page", async () => {
        const { api } = stubApi();

        await expect(loadReCaptchaApi()).resolves.toBe(api);
        expect(document.head.querySelector("script")).toBeNull();
    });
});

describe("mountReCaptcha", () => {
    it("renders the widget with what the store configured", async () => {
        const { rendered } = stubApi();
        const element = render(settings({ theme: "dark", size: "compact" }));

        await mountReCaptcha(element);

        expect(rendered[0].element).toBe(element);
        expect(rendered[0].parameters.sitekey).toBe("site-key");
        expect(rendered[0].parameters.theme).toBe("dark");
        expect(rendered[0].parameters.size).toBe("compact");
    });

    it("renders an invisible challenge as invisible whatever size says", async () => {
        const { rendered } = stubApi();

        await mountReCaptcha(render(settings({ invisible: true, size: "normal", badge: "bottomright" })));

        expect(rendered[0].parameters.size).toBe("invisible");
        expect(rendered[0].parameters.badge).toBe("bottomright");
    });

    it("reads an invisible flag that arrives as text", async () => {
        const { rendered } = stubApi();

        await mountReCaptcha(render(settings({ invisible: "0", size: "compact" })));

        expect(rendered[0].parameters.size).toBe("compact");
    });

    it("renders one widget per form however often it is asked", async () => {
        const { rendered } = stubApi();
        const element = render();

        await mountReCaptcha(element);
        await mountReCaptcha(element);

        expect(rendered).toHaveLength(1);
    });

    it("renders again when the page swapped the slot for a fresh one", async () => {
        const { rendered } = stubApi();
        const first = render();
        await mountReCaptcha(first);

        const replacement = render();
        await mountReCaptcha(replacement);

        expect(first.isConnected).toBe(false);
        expect(rendered).toHaveLength(2);
        expect(rendered[1].element).toBe(replacement);
    });

    // A slot the platform left empty carries no settings at all.
    it("does nothing for an element with no settings", async () => {
        const { rendered } = stubApi();
        document.body.innerHTML = '<div class="field-recaptcha"></div>';

        await mountReCaptcha(document.querySelector(".field-recaptcha") as HTMLElement);

        expect(rendered).toHaveLength(0);
    });

    it("does nothing when the settings are not readable", async () => {
        const { rendered } = stubApi();
        document.body.innerHTML = `<div class="field-recaptcha" data-recaptcha="{nonsense"></div>`;

        await mountReCaptcha(document.querySelector(".field-recaptcha") as HTMLElement);

        expect(rendered).toHaveLength(0);
    });
});

describe("mountReCaptchaFields", () => {
    it("mounts the slots under the root it is given", async () => {
        const { rendered } = stubApi();
        render();

        await mountReCaptchaFields(document);

        expect(rendered).toHaveLength(1);
    });

    it("leaves a slot that is already rendered alone", async () => {
        const { rendered } = stubApi();
        render();

        await mountReCaptchaFields(document);
        await mountReCaptchaFields(document);

        expect(rendered).toHaveLength(1);
    });
});

describe("tokenFor", () => {
    it("hands back the token the shopper already produced", async () => {
        const { responses } = stubApi();
        await mountReCaptcha(render());
        responses.set(0, "ticked-token");

        await expect(tokenFor("customer_login")).resolves.toBe("ticked-token");
    });

    // Nothing for the shopper to click, so the token has to be asked for.
    it("executes an invisible challenge to get one", async () => {
        stubApi();
        await mountReCaptcha(render(settings({ invisible: true })));

        await expect(tokenFor("customer_login")).resolves.toBe("token-from-execute");
    });

    // A form the store did not put a challenge on must not be made to wait for
    // one that will never arrive.
    it("answers null for a form that carries no challenge", async () => {
        stubApi();

        await expect(tokenFor("place_order")).resolves.toBeNull();
    });
});

describe("bindReCaptchaFields", () => {
    it("mounts every slot on the page", async () => {
        const { rendered } = stubApi();
        render();

        bindReCaptchaFields(document.body);
        await Promise.resolve();
        await Promise.resolve();

        expect(rendered).toHaveLength(1);
    });

    it("holds an invisible form's submit until the token exists", async () => {
        stubApi();
        const element = render(settings({ invisible: true }));
        const form = element.closest("form") as HTMLFormElement;
        const submitted = vi.fn();
        form.requestSubmit = submitted;

        bindReCaptchaFields(document.body);
        await Promise.resolve();
        await Promise.resolve();

        const event = new Event("submit", { bubbles: true, cancelable: true });
        form.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);

        await Promise.resolve();
        await Promise.resolve();
        expect(submitted).toHaveBeenCalled();
    });

    it("lets a solved visible challenge submit on its own", async () => {
        const { responses } = stubApi();
        const element = render();
        const form = element.closest("form") as HTMLFormElement;

        bindReCaptchaFields(document.body);
        await mountReCaptcha(element);
        responses.set(0, "ticked-token");

        const event = new Event("submit", { bubbles: true, cancelable: true });
        form.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(false);
    });
});

const mountedForm = async (over: Record<string, unknown> = {}): Promise<HTMLFormElement> => {
    const element = render(settings(over));
    element.setAttribute("data-err-required", "Please verify that you are not a robot.");
    const form = element.closest("form") as HTMLFormElement;
    bindReCaptchaFields(document.body);
    await vi.waitFor(() => expect(element.isConnected).toBe(true));
    await mountReCaptcha(element);
    return form;
};

const trySubmit = (form: HTMLFormElement): Event => {
    const event = new Event("submit", { bubbles: true, cancelable: true });
    form.dispatchEvent(event);
    return event;
};

describe("an invisible challenge guarding a form another listener also submits", () => {
    const listenersSeeing = (form: HTMLFormElement): { reached: Event[]; stop: () => void } => {
        const reached: Event[] = [];
        const listener = (event: Event) => {
            if (!event.defaultPrevented) {
                reached.push(event);
            }
        };
        document.addEventListener("submit", listener);
        form.requestSubmit = () => {
            trySubmit(form);
        };
        return { reached, stop: () => document.removeEventListener("submit", listener) };
    };

    it("lets the bubbling listeners see one submit, the one carrying the token", async () => {
        stubApi();
        const form = await mountedForm({ invisible: true });
        const { reached, stop } = listenersSeeing(form);

        const first = trySubmit(form);

        expect(first.defaultPrevented).toBe(true);
        expect(reached).toHaveLength(0);
        await vi.waitFor(() => expect(reached).toHaveLength(1));
        stop();
    });

    it("stops the original event from reaching other document listeners", async () => {
        stubApi();
        const form = await mountedForm({ invisible: true });
        const later = vi.fn();
        document.addEventListener("submit", later);
        form.requestSubmit = vi.fn();

        trySubmit(form);

        expect(later).not.toHaveBeenCalled();
        document.removeEventListener("submit", later);
    });

    it("clears the marker right after the resubmit", async () => {
        stubApi();
        const form = await mountedForm({ invisible: true });
        form.requestSubmit = vi.fn();

        trySubmit(form);

        await vi.waitFor(() => expect(form.requestSubmit).toHaveBeenCalled());
        expect(form.dataset.recaptchaCleared).toBeUndefined();
    });

    it("clears the marker even when the resubmit throws", async () => {
        stubApi();
        const form = await mountedForm({ invisible: true });
        const failure = new Error("blocked");
        form.requestSubmit = vi.fn(() => {
            throw failure;
        });
        const unhandled = vi.fn();
        process.on("unhandledRejection", unhandled);

        trySubmit(form);

        await vi.waitFor(() => expect(form.requestSubmit).toHaveBeenCalled());
        expect(form.dataset.recaptchaCleared).toBeUndefined();
        process.off("unhandledRejection", unhandled);
    });

    it("guards the next attempt again after a completed one", async () => {
        stubApi();
        const form = await mountedForm({ invisible: true });
        form.requestSubmit = vi.fn();

        const first = trySubmit(form);
        await vi.waitFor(() => expect(form.requestSubmit).toHaveBeenCalledTimes(1));
        const second = trySubmit(form);

        expect(first.defaultPrevented).toBe(true);
        expect(second.defaultPrevented).toBe(true);
        await vi.waitFor(() => expect(form.requestSubmit).toHaveBeenCalledTimes(2));
    });

    it("announces the failure when the token cannot be had", async () => {
        const { api } = stubApi();
        const form = await mountedForm({ invisible: true });
        form.requestSubmit = vi.fn();
        api.getResponse = () => {
            throw new Error("quota");
        };

        trySubmit(form);

        await vi.waitFor(() => {
            const region = form.querySelector("[data-recaptcha-error]") as HTMLElement;
            expect(region.textContent).toBe("Please verify that you are not a robot.");
        });
        expect(form.requestSubmit).not.toHaveBeenCalled();
        expect(form.dataset.recaptchaCleared).toBeUndefined();
    });
});

describe("a visible challenge left unsolved", () => {
    it("blocks the submit and keeps it from reaching other listeners", async () => {
        stubApi();
        const form = await mountedForm();
        const later = vi.fn();
        document.addEventListener("submit", later);

        const event = trySubmit(form);

        expect(event.defaultPrevented).toBe(true);
        expect(later).not.toHaveBeenCalled();
        document.removeEventListener("submit", later);
    });

    it("announces the localized error in an assertive live region and moves focus to it", async () => {
        stubApi();
        const form = await mountedForm();

        trySubmit(form);

        const region = form.querySelector("[data-recaptcha-error]") as HTMLElement;
        expect(region.getAttribute("role")).toBe("alert");
        expect(region.getAttribute("aria-live")).toBe("assertive");
        expect(region.textContent).toBe("Please verify that you are not a robot.");
        expect(document.activeElement).toBe(region);
    });

    it("reuses the error region the page already carries", async () => {
        stubApi();
        const element = render();
        element.setAttribute("data-err-required", "Verify first.");
        element.insertAdjacentHTML("afterend", '<p data-recaptcha-error role="alert" aria-live="assertive"></p>');
        const form = element.closest("form") as HTMLFormElement;
        bindReCaptchaFields(document.body);
        await mountReCaptcha(element);

        trySubmit(form);

        expect(form.querySelectorAll("[data-recaptcha-error]")).toHaveLength(1);
        expect((form.querySelector("[data-recaptcha-error]") as HTMLElement).textContent).toBe("Verify first.");
    });

    it("falls back to the form's required message when the widget has none", async () => {
        stubApi();
        const element = render();
        const form = element.closest("form") as HTMLFormElement;
        form.setAttribute("data-err-required", "This is a required field.");
        bindReCaptchaFields(document.body);
        await mountReCaptcha(element);

        trySubmit(form);

        expect((form.querySelector("[data-recaptcha-error]") as HTMLElement).textContent).toBe(
            "This is a required field.",
        );
    });

    it("clears the error once the shopper completes the challenge", async () => {
        const { rendered } = stubApi();
        const form = await mountedForm();
        trySubmit(form);

        (rendered[0].parameters.callback as (token: string) => void)("solved");

        expect((form.querySelector("[data-recaptcha-error]") as HTMLElement).textContent).toBe("");
    });

    it("lets the submit through once the widget holds a response", async () => {
        const { responses } = stubApi();
        const form = await mountedForm();
        responses.set(0, "ticked-token");

        const event = trySubmit(form);

        expect(event.defaultPrevented).toBe(false);
    });

    it("lets the submit through when the token already sits in the form's response field", async () => {
        stubApi();
        const form = await mountedForm();
        form.insertAdjacentHTML("beforeend", '<textarea name="g-recaptcha-response">token</textarea>');

        expect(trySubmit(form).defaultPrevented).toBe(false);
    });

    it("blocks a form whose widget never mounted rather than posting an empty token", async () => {
        const element = render();
        const form = element.closest("form") as HTMLFormElement;
        bindReCaptchaFields(document.body);

        expect(trySubmit(form).defaultPrevented).toBe(true);
    });

    it("lets self-managed island forms submit without capture-phase interception", async () => {
        stubApi();
        const form = await mountedForm();
        form.dataset.recaptchaManaged = "1";

        expect(trySubmit(form).defaultPrevented).toBe(false);
    });
});

describe("captcha providers", () => {
    const providerApi = (): { api: GReCaptcha; rendered: Rendered[]; resets: number[]; responses: Map<number, string> } => {
        const rendered: Rendered[] = [];
        const resets: number[] = [];
        const responses = new Map<number, string>();
        const api: GReCaptcha = {
            render(element, parameters) {
                rendered.push({ element, parameters: parameters as unknown as Record<string, unknown> });
                return rendered.length - 1;
            },
            execute() {},
            reset(widgetId) {
                resets.push(widgetId);
            },
            getResponse(widgetId) {
                return responses.get(widgetId) ?? "";
            },
        };
        return { api, rendered, resets, responses };
    };

    afterEach(() => {
        vi.useRealTimers();
    });

    it("renders through the provider the settings name instead of loading the vendor script", async () => {
        const { api, rendered } = providerApi();
        const loader = vi.fn(async () => api);
        registerCaptchaProvider("turnstile", loader);
        const element = render(settings({ provider: "turnstile", sitekey: "0x4AAAA" }));

        await mountReCaptcha(element);

        expect(loader).toHaveBeenCalledWith(expect.objectContaining({ provider: "turnstile", sitekey: "0x4AAAA" }), document);
        expect(rendered[0].element).toBe(element);
        expect(rendered[0].parameters.sitekey).toBe("0x4AAAA");
        expect(document.head.querySelector("script")).toBeNull();
    });

    it("answers a token from the provider's widget", async () => {
        const { api, responses } = providerApi();
        registerCaptchaProvider("turnstile", async () => api);
        await mountReCaptcha(render(settings({ provider: "turnstile" })));
        responses.set(0, "turnstile-token");

        await expect(tokenFor("customer_login")).resolves.toBe("turnstile-token");
    });

    it("resets the provider's widget", async () => {
        const { api, resets } = providerApi();
        registerCaptchaProvider("turnstile", async () => api);
        await mountReCaptcha(render(settings({ provider: "turnstile" })));

        resetToken("customer_login");

        await vi.waitFor(() => expect(resets).toEqual([0]));
    });

    it("waits for a provider that registers after the slot was found", async () => {
        const { api, rendered } = providerApi();
        const mounting = mountReCaptcha(render(settings({ provider: "turnstile" })));

        registerCaptchaProvider("turnstile", async () => api);
        await mounting;

        expect(rendered).toHaveLength(1);
    });

    it("gives up on a provider that never registers", async () => {
        vi.useFakeTimers();
        const mounting = mountReCaptcha(render(settings({ provider: "turnstile" })));
        const outcome = expect(mounting).rejects.toThrow('no provider registered for "turnstile"');

        await vi.advanceTimersByTimeAsync(10000);

        await outcome;
        expect(document.head.querySelector("script")).toBeNull();
    });

    it("keeps the vendor script for a slot that names no provider", async () => {
        const { rendered } = stubApi();
        const loader = vi.fn();
        registerCaptchaProvider("turnstile", loader);

        await mountReCaptcha(render());

        expect(loader).not.toHaveBeenCalled();
        expect(rendered).toHaveLength(1);
    });

    it("keeps the vendor script for a slot whose provider is empty", async () => {
        const { rendered } = stubApi();

        await mountReCaptcha(render(settings({ provider: "" })));

        expect(rendered).toHaveLength(1);
    });
});
