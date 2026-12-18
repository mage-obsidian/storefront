// This file is part of the MageObsidian - CloudflareTurnstile project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { registerCaptchaProvider, type GReCaptcha, type ReCaptchaSettings } from "MageObsidian_Storefront::js/recaptcha";

export const PROVIDER = "turnstile";
export const RESPONSE_FIELD = "g-recaptcha-response";
export const ACTION_MAX_LENGTH = 32;

export const actionFor = (formKey: string): string => formKey.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, ACTION_MAX_LENGTH);

const API = "https://challenges.cloudflare.com/turnstile/v0/api.js";
const READY = "mageObsidianTurnstileReady";
const THEMES = new Set(["auto", "light", "dark"]);
const SIZES = new Set(["normal", "flexible", "compact"]);

interface TurnstileParameters {
    sitekey: string;
    theme: string;
    size: string;
    action?: string;
    language?: string;
    callback?: (token: string) => void;
    "expired-callback"?: () => void;
    "response-field-name": string;
    "refresh-expired": "auto";
}

export interface TurnstileApi {
    render(element: HTMLElement, parameters: TurnstileParameters): string | undefined;
    execute(widgetId: string): void;
    reset(widgetId: string): void;
    getResponse(widgetId: string): string | undefined;
}

interface RenderRequest {
    sitekey: string;
    size?: string;
    theme?: string;
    callback?: (token: string) => void;
    "expired-callback"?: () => void;
}

type Holder = Window & { turnstile?: TurnstileApi; [key: string]: unknown };

const widgetIds: string[] = [];
let loading: Promise<TurnstileApi> | null = null;

export function resetTurnstileModule(): void {
    widgetIds.length = 0;
    loading = null;
}

export function loadTurnstileApi(doc: Document = document): Promise<TurnstileApi> {
    if (loading) {
        return loading;
    }

    loading = new Promise<TurnstileApi>((resolve, reject) => {
        const holder = doc.defaultView as unknown as Holder | null;
        if (!holder) {
            reject(new Error("turnstile: no window to load into"));
            return;
        }
        if (holder.turnstile?.render) {
            resolve(holder.turnstile);
            return;
        }

        holder[READY] = () => {
            if (holder.turnstile?.render) {
                resolve(holder.turnstile);
            } else {
                reject(new Error("turnstile: the API loaded without a renderer"));
            }
        };

        const script = doc.createElement("script");
        script.src = `${API}?render=explicit&onload=${READY}`;
        script.async = true;
        script.defer = true;
        script.addEventListener("error", () => reject(new Error("turnstile: the API could not be reached")));
        doc.head.appendChild(script);
    });

    loading.catch(() => {
        loading = null;
    });

    return loading;
}

function widgetIdOf(id: number): string {
    const widgetId = widgetIds[id];
    if (widgetId === undefined) {
        throw new Error(`turnstile: no widget ${id}`);
    }
    return widgetId;
}

function adapt(api: TurnstileApi, language: string, action: string): GReCaptcha {
    return {
        render(element: HTMLElement, request: RenderRequest): number {
            if (action) {
                element.setAttribute("data-action", action);
            }
            const widgetId = api.render(element, {
                sitekey: request.sitekey,
                theme: THEMES.has(request.theme ?? "") ? (request.theme as string) : "auto",
                size: SIZES.has(request.size ?? "") ? (request.size as string) : "normal",
                ...(action ? { action } : {}),
                ...(language ? { language } : {}),
                ...(request.callback ? { callback: request.callback } : {}),
                ...(request["expired-callback"] ? { "expired-callback": request["expired-callback"] } : {}),
                "response-field-name": RESPONSE_FIELD,
                "refresh-expired": "auto",
            });
            if (widgetId === undefined) {
                throw new Error("turnstile: the widget could not be rendered");
            }
            widgetIds.push(widgetId);
            return widgetIds.length - 1;
        },
        execute(id: number): void {
            api.execute(widgetIdOf(id));
        },
        reset(id: number): void {
            api.reset(widgetIdOf(id));
        },
        getResponse(id: number): string {
            return api.getResponse(widgetIdOf(id)) ?? "";
        },
    };
}

export function registerTurnstileProvider(): void {
    registerCaptchaProvider(PROVIDER, async (settings: ReCaptchaSettings, doc: Document) =>
        adapt(await loadTurnstileApi(doc), settings.lang, actionFor(settings.formKey)),
    );
}

registerTurnstileProvider();
