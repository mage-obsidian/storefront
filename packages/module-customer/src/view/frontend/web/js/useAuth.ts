// This file is part of the MageObsidian - Customer project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { customerSections } from "MageObsidian_ModernFrontend::js/customer-sections";
import { bool, shape, text, type Decoded } from "MageObsidian_ModernFrontend::js/payload";
import { requireCookies } from "mage-obsidian/runtime/cookies.ts";
import ensureFormKey from "MageObsidian_Storefront::js/form-key-provider";

// AJAX sign-in over Magento's native `customer/ajax/login` endpoint — the
// progressive enhancement layered on top of the native loginPost form. On
// success it refreshes customer-data so the header account state and cart badge
// reflect the new session without a full page reload, then hands the caller a
// redirect target. Reused by the login enhancer (and, later, an inline/modal
// login). The native <form> remains the fallback when JS is unavailable.

export interface LoginRequest {
    /** Full URL of the customer/ajax/login endpoint (resolved server-side). */
    url: string;
    username: string;
    password: string;
    /** Magento login context; "default" unless signing in mid-checkout. */
    context?: string;
    /** Captcha form the attempt belongs to; see CAPTCHA_FORM_ID. */
    captchaFormId?: string;
    /** Solution, once a template renders the challenge. */
    captchaString?: string;
    recaptchaToken?: string;
    rememberMe?: boolean;
}

/**
 * Magento_Captcha's plugin on the ajax endpoint reads the form id straight off
 * the JSON body and hands it to the captcha helper. Omitting it is not benign:
 * the helper indexes an array by the null, which PHP 8.4+ rejects, so the whole
 * endpoint answers 500 before the credentials are ever looked at.
 */
export const CAPTCHA_FORM_ID = "user_login";

export interface LoginResult {
    ok: boolean;
    message?: string;
    /** Where the server wants the browser to land after a successful sign-in. */
    redirectUrl?: string;
}

const ajaxLoginResponse = shape({
    errors: bool(false),
    message: text(undefined),
    redirectUrl: text(undefined),
});

type AjaxLoginResponse = NonNullable<Decoded<typeof ajaxLoginResponse>>;

const NO_ANSWER: AjaxLoginResponse = { errors: false, message: undefined, redirectUrl: undefined };

function withContext(url: string, context: string | undefined): string {
    if (!context || context === "default") {
        return url;
    }
    return `${url}${url.includes("?") ? "&" : "?"}context=${encodeURIComponent(context)}`;
}

export function useAuth() {
    const customerData = customerSections();

    async function login(req: LoginRequest): Promise<LoginResult> {
        if (!requireCookies()) {
            return { ok: false };
        }
        // Keeps the form_key cookie alive for the native fallback form; the ajax
        // endpoint authenticates on the credentials themselves.
        ensureFormKey();

        let payload = NO_ANSWER;
        let ok = false;
        try {
            const response = await fetch(withContext(req.url, req.context), {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "X-Requested-With": "XMLHttpRequest",
                },
                body: JSON.stringify({
                    username: req.username,
                    password: req.password,
                    context: req.context ?? "default",
                    captcha_form_id: req.captchaFormId ?? CAPTCHA_FORM_ID,
                    captcha_string: req.captchaString ?? "",
                    ...(req.rememberMe ? { persistent_remember_me: true } : {}),
                    ...(req.recaptchaToken ? { "g-recaptcha-response": req.recaptchaToken } : {}),
                }),
                credentials: "same-origin",
            });
            payload = ajaxLoginResponse(await response.json().catch(() => null)) ?? NO_ANSWER;
            ok = response.ok && !payload.errors;
        } catch {
            ok = false;
        }

        // Refresh sections only on success; a failed attempt leaves state intact.
        if (ok) {
            await customerData.reload();
        }

        return { ok, message: payload.message, redirectUrl: payload.redirectUrl };
    }

    return { login };
}

export default useAuth;
