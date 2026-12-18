// This file is part of the MageObsidian - Customer project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { mount } from "@vue/test-utils";
import AccountMenu from "./AccountMenu.vue";
import { __setSection, __setStale, __reset } from "../../../../../Test/Js/stubs/customerData.ts";
import { i18n } from "mage-obsidian/runtime/i18nCore.ts";

const URLS = {
    accountUrl: "/customer/account",
    loginUrl: "/customer/account/login",
    logoutUrl: "/customer/account/logout",
    ordersUrl: "/sales/order/history",
    addressesUrl: "/customer/address",
};

afterEach(() => vi.restoreAllMocks());

describe("AccountMenu.vue", () => {
    beforeEach(() => __reset());

    it("shows a Sign In link for guests", async () => {
        __setSection("customer", {});
        const wrapper = mount(AccountMenu, { props: { ...URLS, signInLabel: "Sign In" } });
        await wrapper.vm.$nextTick();

        const link = wrapper.get("a");
        expect(link.text()).toBe("Sign In");
        expect(link.attributes("href")).toBe("/customer/account/login");
        expect(wrapper.find("button").exists()).toBe(false);
    });

    it("offers a guest the way to register next to the way in", async () => {
        __setSection("customer", {});
        const wrapper = mount(AccountMenu, {
            props: { ...URLS, registerUrl: "/customer/account/create", signInLabel: "Sign In", createAccountLabel: "Create an Account" },
        });
        await wrapper.vm.$nextTick();

        const create = wrapper.get("a[href='/customer/account/create']");
        expect(create.text()).toBe("Create an Account");
        expect(wrapper.get("a[href='/customer/account/login']").text()).toBe("Sign In");
    });

    it("does not offer registration to a signed-in customer", async () => {
        __setSection("customer", { firstname: "Ada" });
        const wrapper = mount(AccountMenu, {
            props: { ...URLS, registerUrl: "/customer/account/create", createAccountLabel: "Create an Account" },
        });
        await wrapper.vm.$nextTick();

        expect(wrapper.find("a[href='/customer/account/create']").exists()).toBe(false);
    });

    it("greets a customer by the first name the customer section carries", async () => {
        __setSection("customer", { fullname: "Ada Lovelace", firstname: "Ada", websiteId: "1" });
        const wrapper = mount(AccountMenu, { props: URLS });
        await wrapper.vm.$nextTick();

        expect(wrapper.get("button").text()).toContain("Ada");
    });

    it("offers no registration link when the page names no address for it", async () => {
        __setSection("customer", {});
        const wrapper = mount(AccountMenu, { props: { ...URLS, signInLabel: "Sign In" } });
        await wrapper.vm.$nextTick();

        expect(wrapper.findAll("a")).toHaveLength(1);
    });

    it("renders neither branch until the customer section says which one is true", async () => {
        const wrapper = mount(AccountMenu, { props: { ...URLS, signInLabel: "Sign In" } });
        await wrapper.vm.$nextTick();

        expect(wrapper.find("a").exists()).toBe(false);
        expect(wrapper.find("button").exists()).toBe(false);
    });

    it("renders guest links immediately when customer-data reports clean cold guest state", async () => {
        __setStale(false);
        const wrapper = mount(AccountMenu, {
            props: { ...URLS, registerUrl: "/customer/account/create", signInLabel: "Sign In", createAccountLabel: "Create an Account" },
        });
        await wrapper.vm.$nextTick();

        expect(wrapper.get("a[href='/customer/account/login']").text()).toBe("Sign In");
        expect(wrapper.get("a[href='/customer/account/create']").text()).toBe("Create an Account");
    });

    // The first render must match the markup the server sent, whatever the browser
    // already knows, or hydration discards the island and the header is repainted.
    it("renders the pre-paint hint before mounting resolves the section", () => {
        __setSection("customer", {});
        const wrapper = mount(AccountMenu, { props: { ...URLS, signInLabel: "Sign In" } });

        const hint = wrapper.get("span.mo-prepaint-guest");
        expect(hint.text()).toBe("Sign In");
        expect(wrapper.find("a").exists()).toBe(false);
    });

    it("shows a disclosure with the first name when logged in", async () => {
        __setSection("customer", { firstname: "Ada" });
        const wrapper = mount(AccountMenu, { props: { ...URLS } });
        await wrapper.vm.$nextTick();

        const trigger = wrapper.get("button");
        expect(trigger.text()).toContain("Ada");
        expect(trigger.attributes("aria-expanded")).toBe("false");
        expect(trigger.attributes("aria-label")).toContain("Ada");
        // Collapsed: the panel is not rendered.
        expect(wrapper.find("ul").exists()).toBe(false);
    });

    it("opens the menu with account links and toggles aria-expanded", async () => {
        __setSection("customer", { firstname: "Ada" });
        const wrapper = mount(AccountMenu, {
            props: { ...URLS, myOrdersLabel: "My Orders", signOutLabel: "Sign Out" },
            attachTo: document.body,
        });
        await wrapper.vm.$nextTick();

        await wrapper.get("button").trigger("click");
        expect(wrapper.get("button").attributes("aria-expanded")).toBe("true");

        const links = wrapper.findAll("ul a");
        const labels = links.map((l) => l.text());
        expect(labels).toContain("My Orders");
        expect(labels).toContain("Sign Out");
        const logout = links.find((l) => l.text() === "Sign Out");
        expect(logout?.attributes("href")).toBe("/customer/account/logout");

        wrapper.unmount();
    });

    it("closes on Escape", async () => {
        __setSection("customer", { firstname: "Ada" });
        const wrapper = mount(AccountMenu, { props: { ...URLS }, attachTo: document.body });
        await wrapper.vm.$nextTick();

        await wrapper.get("button").trigger("click");
        expect(wrapper.find("ul").exists()).toBe(true);

        await wrapper.get("div").trigger("keydown.escape");
        expect(wrapper.find("ul").exists()).toBe(false);

        wrapper.unmount();
    });
});

describe("AccountMenu.vue — dismissing the disclosure", () => {
    beforeEach(() => __reset());

    const elsewhere = (): HTMLElement => {
        const node = document.createElement("a");
        node.href = "/elsewhere";
        document.body.appendChild(node);
        return node;
    };

    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

    const openPanel = async () => {
        __setSection("customer", { firstname: "Ada" });
        const wrapper = mount(AccountMenu, { props: { ...URLS }, attachTo: document.body });
        await wrapper.vm.$nextTick();
        await wrapper.get("button").trigger("click");
        await settle();
        expect(wrapper.get("button").attributes("aria-expanded")).toBe("true");
        return wrapper;
    };

    it("closes when the click lands outside", async () => {
        const wrapper = await openPanel();

        elsewhere().dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
        await settle();
        await wrapper.vm.$nextTick();

        expect(wrapper.get("button").attributes("aria-expanded")).toBe("false");

        wrapper.unmount();
    });

    it("stays open when the click lands inside the panel", async () => {
        const wrapper = await openPanel();

        const panel = document.getElementById(wrapper.get("button").attributes("aria-controls") as string)!;
        panel.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
        await settle();
        await wrapper.vm.$nextTick();

        expect(wrapper.get("button").attributes("aria-expanded")).toBe("true");

        wrapper.unmount();
    });

    it("survives a drag that starts inside the panel and releases outside", async () => {
        const wrapper = await openPanel();

        const panel = document.getElementById(wrapper.get("button").attributes("aria-controls") as string)!;
        panel.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        elsewhere().dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
        await settle();
        await wrapper.vm.$nextTick();

        expect(wrapper.get("button").attributes("aria-expanded")).toBe("true");

        wrapper.unmount();
    });
});

describe("AccountMenu.vue — header slot reservation", () => {
    beforeEach(() => __reset());

    it("marks the guest branch as the reserved account slot", async () => {
        __setSection("customer", {});
        const wrapper = mount(AccountMenu, { props: { ...URLS, registerUrl: "/customer/account/create" } });
        await wrapper.vm.$nextTick();

        expect(wrapper.element.classList.contains("mo-account-slot")).toBe(true);
    });

    it("marks the signed-in branch as the same reserved slot", async () => {
        __setSection("customer", { firstname: "Ada" });
        const wrapper = mount(AccountMenu, { props: URLS });
        await wrapper.vm.$nextTick();

        expect(wrapper.element.classList.contains("mo-account-slot")).toBe(true);
    });

    it("keeps the server's pre-paint hint untouched so it can be adopted as is", () => {
        const wrapper = mount(AccountMenu, { props: URLS });

        expect(wrapper.element.className).toBe(
            "mo-prepaint-guest whitespace-nowrap font-mono text-eyebrow uppercase tracking-mono text-ink-soft",
        );
    });
});

describe("module.extend.css — header slot reservation", () => {
    const css = readFileSync(join(process.cwd(), "src/view/frontend/web/css/module.extend.css"), "utf8");

    it("reserves the guest box before paint when data-mo-auth is 0", () => {
        expect(css).toMatch(/:root\[data-mo-auth="0"\] \.mo-prepaint-guest[^{]*\{[^}]*min-width: var\(--mo-account-guest-width\)/s);
        expect(css).toMatch(/:root\[data-mo-auth="0"\] \.mo-account-slot/);
    });

    it("reserves the signed-in box before paint when data-mo-auth is 1, without showing guest text", () => {
        expect(css).toMatch(/:root\[data-mo-auth="1"\] \.mo-prepaint-guest \{[^}]*visibility: hidden/s);
        expect(css).toMatch(/:root\[data-mo-auth="1"\] \.mo-prepaint-guest[^{]*\{[^}]*min-width: var\(--mo-account-auth-width\)/s);
    });

    it("applies the reservation only where the account controls are shown", () => {
        const reservation = css.slice(css.indexOf("@media (min-width: 40rem)"));

        expect(reservation).toContain(".mo-account-slot");
        expect(css.slice(0, css.indexOf("@media (min-width: 40rem)"))).not.toMatch(/min-width: var/);
    });
});

describe("AccountMenu.vue default labels", () => {
    it("words the guest links through the translation layer when the theme passes none", async () => {
        vi.spyOn(i18n, "$t").mockImplementation((phrase: string, ...args: unknown[]) =>
        args.reduce<string>((text, arg, index) => text.replace(`%${index + 1}`, String(arg)), `[es] ${phrase}`),
    );
        __setSection("customer", {});
        const wrapper = mount(AccountMenu, { props: { ...URLS, registerUrl: "/customer/account/create" } });
        await wrapper.vm.$nextTick();

        const links = wrapper.findAll("a").map((link) => link.text());
        expect(links).toEqual(["[es] Sign In", "[es] Create an Account"]);
    });
});
