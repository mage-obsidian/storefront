// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
/**
 * The storefront half of an administrator assisting a customer.
 *
 * When a store switches "Login as Customer" on, an administrator can be browsing
 * inside a real customer's session. The customer whose account it is has a right
 * to know when that is happening, and the administrator needs a way out that is
 * not the customer's own sign-out — so the banner is not decoration, it is the
 * only thing on the page that says whose session this is.
 *
 * The data is per session, so it comes from the platform's private content
 * rather than from the page: the markup ships empty on every page, cacheable,
 * and stays hidden until the sections say otherwise.
 */
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";
import events from "MageObsidian_ModernFrontend::js/events";
import { shape, text, type Decoded } from "MageObsidian_ModernFrontend::js/payload";
import { LifecycleEvent } from "mage-obsidian/runtime/lifecycleEvents.ts";

const assistedSession = shape({ adminUserId: text(undefined), websiteName: text(undefined) });

const customerSection = shape({ fullname: text(undefined) });

export type AssistedSession = NonNullable<Decoded<typeof assistedSession>>;

const BANNER = "[data-assisted-session]";
const SECTION = "loggedAsCustomer";
const CUSTOMER_SECTION = "customer";
export const PINNED_OFFSET = "--obsidian-pinned-offset";

export function noticeFor(session: AssistedSession, fullname: string, template: string): string {
    return template.replace("%1", fullname).replace("%2", session.websiteName ?? "");
}

const isAssisted = (session: AssistedSession | null): session is AssistedSession =>
    session !== null && session.adminUserId !== undefined && session.adminUserId !== "";

/**
 * @returns whether the banner was shown, so a caller can tell "nobody is
 * assisting" from "the sections have not arrived yet".
 */
export function renderNotice(
    banner: HTMLElement,
    rawSession: unknown,
    rawCustomer: unknown,
): boolean {
    const session = assistedSession(rawSession);
    if (!isAssisted(session)) {
        banner.hidden = true;
        return false;
    }

    const notice = banner.querySelector("[data-assisted-session-text]");
    if (notice) {
        notice.textContent = noticeFor(
            session,
            customerSection(rawCustomer)?.fullname ?? "",
            banner.getAttribute("data-assisted-session") || i18n.$t("You are connected as %1 on %2"),
        );
    }
    banner.hidden = false;
    return true;
}

export function syncPinnedOffset(banner: HTMLElement, target: HTMLElement = document.documentElement): void {
    if (banner.hidden) {
        target.style.removeProperty(PINNED_OFFSET);
        return;
    }
    target.style.setProperty(PINNED_OFFSET, `${Math.round(banner.getBoundingClientRect().height)}px`);
}

export function trackPinnedOffset(
    banner: HTMLElement,
    target: HTMLElement = document.documentElement,
    Observer: typeof ResizeObserver | undefined = globalThis.ResizeObserver,
): void {
    syncPinnedOffset(banner, target);
    if (Observer) {
        new Observer(() => syncPinnedOffset(banner, target)).observe(banner);
    }
}

export async function watchAssistedSession(root: ParentNode = document): Promise<void> {
    const banner = root.querySelector<HTMLElement>(BANNER);
    if (!banner) {
        return;
    }

    const { customerSections } = await import("MageObsidian_ModernFrontend::js/customer-sections");
    const customerData = customerSections();

    const paint = (): void => {
        renderNotice(banner, customerData.section(SECTION), customerData.section(CUSTOMER_SECTION));
        syncPinnedOffset(banner);
    };

    trackPinnedOffset(banner);

    paint();
    // The banner ships empty on a cacheable page, so the sections arriving is
    // what decides whether it is ever shown.
    events.observe(LifecycleEvent.SectionReloadAfter, async () => paint());
}

void watchAssistedSession();
