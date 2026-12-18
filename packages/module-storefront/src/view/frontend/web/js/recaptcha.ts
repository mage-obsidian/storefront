// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { bool, shape, text, type Decoded } from "MageObsidian_ModernFrontend::js/payload";

const reCaptchaSettings = shape({
    formKey: text(""),
    sitekey: text(""),
    size: text(""),
    theme: text(""),
    badge: text(""),
    lang: text(""),
    invisible: bool(false),
    provider: text("recaptcha"),
});

export type ReCaptchaSettings = NonNullable<Decoded<typeof reCaptchaSettings>>;

interface RenderParameters {
    sitekey: string;
    size?: string;
    theme?: string;
    badge?: string;
    callback?: (token: string) => void;
    "expired-callback"?: () => void;
}

export interface GReCaptcha {
    render(element: HTMLElement, parameters: RenderParameters): number;
    execute(widgetId: number): void;
    reset(widgetId: number): void;
    getResponse(widgetId: number): string;
}

export type CaptchaProviderLoader = (settings: ReCaptchaSettings, doc: Document) => Promise<GReCaptcha>;

const DEFAULT_PROVIDER = "recaptcha";
const PROVIDER_WAIT_MS = 10000;
const API = "https://www.google.com/recaptcha/api.js";
const READY = "mageObsidianReCaptchaReady";
const FIELD = "[data-recaptcha]";

type Holder = Window & { grecaptcha?: GReCaptcha; [key: string]: unknown };

interface Widget {
    id: number;
    settings: ReCaptchaSettings;
    element: HTMLElement;
    pending: ((token: string) => void)[];
}

const widgets = new Map<string, Widget>();
const bound = new WeakSet<EventTarget>();
const providers = new Map<string, CaptchaProviderLoader>();
const providerWaiters = new Map<string, ((loader: CaptchaProviderLoader) => void)[]>();
let loading: Promise<GReCaptcha> | null = null;

export function resetReCaptchaModule(): void {
    widgets.clear();
    providers.clear();
    providerWaiters.clear();
    loading = null;
}

export function registerCaptchaProvider(name: string, loader: CaptchaProviderLoader): void {
    providers.set(name, loader);
    const waiting = providerWaiters.get(name) ?? [];
    providerWaiters.delete(name);
    waiting.forEach((resolve) => resolve(loader));
}

function providerLoader(name: string): Promise<CaptchaProviderLoader> {
    const registered = providers.get(name);
    if (registered) {
        return Promise.resolve(registered);
    }

    return new Promise<CaptchaProviderLoader>((resolve, reject) => {
        const waiter = (loader: CaptchaProviderLoader): void => {
            clearTimeout(timer);
            resolve(loader);
        };
        const timer = setTimeout(() => {
            providerWaiters.set(
                name,
                (providerWaiters.get(name) ?? []).filter((candidate) => candidate !== waiter),
            );
            reject(new Error(`recaptcha: no provider registered for "${name}"`));
        }, PROVIDER_WAIT_MS);
        providerWaiters.set(name, [...(providerWaiters.get(name) ?? []), waiter]);
    });
}

function apiFor(settings: ReCaptchaSettings, doc: Document): Promise<GReCaptcha> {
    const provider = settings.provider || DEFAULT_PROVIDER;
    if (provider === DEFAULT_PROVIDER) {
        return loadReCaptchaApi(settings.lang, doc);
    }

    return providerLoader(provider).then((load) => load(settings, doc));
}

export function loadReCaptchaApi(lang = "", doc: Document = document): Promise<GReCaptcha> {
    if (loading) {
        return loading;
    }

    loading = new Promise<GReCaptcha>((resolve, reject) => {
        const holder = doc.defaultView as unknown as Holder | null;
        if (!holder) {
            reject(new Error("recaptcha: no window to load into"));
            return;
        }
        if (holder.grecaptcha?.render) {
            resolve(holder.grecaptcha);
            return;
        }

        holder[READY] = () => {
            if (holder.grecaptcha?.render) {
                resolve(holder.grecaptcha);
            } else {
                reject(new Error("recaptcha: the API loaded without a renderer"));
            }
        };

        const script = doc.createElement("script");
        const language = lang ? `&hl=${encodeURIComponent(lang)}` : "";
        script.src = `${API}?render=explicit&onload=${READY}${language}`;
        script.async = true;
        script.defer = true;
        script.addEventListener("error", () => reject(new Error("recaptcha: the API could not be reached")));
        doc.head.appendChild(script);
    });

    return loading;
}

function settingsOf(element: HTMLElement): ReCaptchaSettings | null {
    const raw = element.getAttribute("data-recaptcha");
    if (!raw) {
        return null;
    }

    try {
        const parsed = reCaptchaSettings(JSON.parse(raw));
        return parsed?.sitekey && parsed.formKey ? parsed : null;
    } catch {
        return null;
    }
}

function settle(widget: Widget, token: string): void {
    const waiting = widget.pending.splice(0, widget.pending.length);
    waiting.forEach((resolve) => resolve(token));
}

export async function mountReCaptcha(element: HTMLElement, doc: Document = document): Promise<Widget | null> {
    const settings = settingsOf(element);
    if (!settings) {
        return null;
    }
    const existing = widgets.get(settings.formKey);
    if (existing && existing.element.isConnected) {
        return existing;
    }

    const api = await apiFor(settings, doc);
    const widget: Widget = { id: -1, settings, element, pending: [] };

    widget.id = api.render(element, {
        sitekey: settings.sitekey,
        size: settings.invisible ? "invisible" : settings.size || "normal",
        theme: settings.theme || "light",
        ...(settings.badge ? { badge: settings.badge } : {}),
        callback: (token: string) => {
            clearError(element);
            settle(widget, token);
        },
        "expired-callback": () => settle(widget, ""),
    });

    widgets.set(settings.formKey, widget);
    return widget;
}

/**
 * The token for a form, executing an invisible challenge if that is what the
 * store configured. Null when the form carries no challenge at all, which is
 * what a caller sends when the platform is not asking for one.
 */
export async function tokenFor(formKey: string, doc: Document = document): Promise<string | null> {
    const widget = widgets.get(formKey);
    if (!widget) {
        return null;
    }

    const api = await apiFor(widget.settings, doc);
    const existing = api.getResponse(widget.id);
    if (existing) {
        return existing;
    }
    if (!widget.settings.invisible) {
        return "";
    }

    return new Promise<string>((resolve) => {
        widget.pending.push(resolve);
        api.execute(widget.id);
    });
}

export function resetToken(formKey: string, doc: Document = document): void {
    const widget = widgets.get(formKey);
    if (widget) {
        void apiFor(widget.settings, doc)
            .then((api) => api.reset(widget.id))
            .catch(() => undefined);
    }
}

const ERROR = "[data-recaptcha-error]";
const RESPONSE = '[name="g-recaptcha-response"]';

function scopeOf(element: HTMLElement): ParentNode {
    return element.closest("form") ?? element.parentElement ?? element.ownerDocument;
}

function errorRegion(element: HTMLElement): HTMLElement {
    const existing = scopeOf(element).querySelector<HTMLElement>(ERROR);
    if (existing) {
        return existing;
    }

    const region = element.ownerDocument.createElement("div");
    region.setAttribute("data-recaptcha-error", "");
    region.setAttribute("role", "alert");
    region.setAttribute("aria-live", "assertive");
    region.setAttribute("tabindex", "-1");
    element.insertAdjacentElement("afterend", region);

    return region;
}

function announceError(element: HTMLElement, form: HTMLFormElement): void {
    const region = errorRegion(element);
    region.textContent = element.dataset.errRequired ?? form.dataset.errRequired ?? "";
    region.focus();
}

function clearError(element: HTMLElement): void {
    const region = scopeOf(element).querySelector<HTMLElement>(ERROR);
    if (region) {
        region.textContent = "";
    }
}

function hasVisibleToken(form: HTMLFormElement, settings: ReCaptchaSettings, doc: Document): boolean {
    if (form.querySelector<HTMLTextAreaElement>(RESPONSE)?.value) {
        return true;
    }

    const widget = widgets.get(settings.formKey);
    const api = (doc.defaultView as unknown as Holder | null)?.grecaptcha;

    return Boolean(widget && api?.getResponse(widget.id));
}

function resubmit(form: HTMLFormElement): void {
    form.dataset.recaptchaCleared = "1";
    try {
        form.requestSubmit();
    } finally {
        delete form.dataset.recaptchaCleared;
    }
}

function guardReCaptchaSubmits(root: ParentNode & EventTarget, doc: Document): void {
    root.addEventListener(
        "submit",
        (event) => {
            const form = event.target;
            if (
                !(form instanceof HTMLFormElement) ||
                form.dataset.recaptchaCleared === "1" ||
                form.dataset.recaptchaManaged === "1"
            ) {
                return;
            }

            const element = form.querySelector<HTMLElement>(FIELD);
            const settings = element ? settingsOf(element) : null;
            if (!element || !settings) {
                return;
            }

            if (!settings.invisible) {
                if (!hasVisibleToken(form, settings, doc)) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                    announceError(element, form);
                }
                return;
            }

            event.preventDefault();
            event.stopImmediatePropagation();
            tokenFor(settings.formKey, doc).then(
                () => resubmit(form),
                () => announceError(element, form),
            );
        },
        true,
    );
}

export async function mountReCaptchaFields(root: ParentNode = document, doc: Document = document): Promise<void> {
    await Promise.all(
        Array.from(root.querySelectorAll<HTMLElement>(FIELD)).map((element) =>
            mountReCaptcha(element, doc).catch(() => undefined),
        ),
    );
}

export function bindReCaptchaFields(root: ParentNode & EventTarget = document, doc: Document = document): void {
    if (bound.has(root)) {
        return;
    }
    bound.add(root);

    guardReCaptchaSubmits(root, doc);
    root.querySelectorAll<HTMLElement>(FIELD).forEach((element) => {
        void mountReCaptcha(element, doc).catch(() => undefined);
    });
}

bindReCaptchaFields();
