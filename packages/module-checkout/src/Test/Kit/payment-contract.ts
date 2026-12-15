// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { expect, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import PaymentMethodRenderer from 'MageObsidian_Checkout::checkout/PaymentMethodRenderer';
import { resetRendererScripts, type RendererScript } from 'MageObsidian_Checkout::js/renderer-source';

export interface PaymentDescriptorFixture {
    component: string;
    scripts?: RendererScript[];
    placeOrderHeaders?: string[];
    storeScopedProviders?: string[];
}

export const KIT_SRI = 'sha384-oqVuAfXRKap7fdgcCY5uykM6+R9GqQ8K/uxy9rx7HNQlGYl1kPzQho1wx4JwY8wC';

export const rendererStub = (name: string): string => `../../../../../Test/Js/stubs/${name}.vue`;

export const scriptFixture = (overrides: Partial<RendererScript> = {}): RendererScript => ({
    src: 'https://js.gateway.test/sdk.js',
    required: true,
    integrity: KIT_SRI,
    ...overrides,
});

export const descriptorFixture = (overrides: Partial<PaymentDescriptorFixture> = {}): PaymentDescriptorFixture => ({
    component: rendererStub('GatewayRenderer'),
    scripts: [scriptFixture()],
    placeOrderHeaders: ['X-Idempotency-Key'],
    ...overrides,
});

export function expectDescriptorHonoursContractV2(descriptor: PaymentDescriptorFixture): void {
    expect(typeof descriptor.component).toBe('string');
    expect(descriptor.component).not.toBe('');
    for (const script of descriptor.scripts ?? []) {
        expect(new URL(script.src).protocol).toBe('https:');
        expect(typeof script.required).toBe('boolean');
        expect(Boolean(script.integrity) !== Boolean(script.reason)).toBe(true);
    }
    for (const name of descriptor.placeOrderHeaders ?? []) {
        expect(name).toMatch(/^[A-Za-z0-9][A-Za-z0-9-]*$/);
    }
}

export type ScriptOutcome = 'load' | 'error';

export interface ScriptHost {
    requested: HTMLScriptElement[];
    restore(): void;
}

export function stubScriptLoading(outcomes: Record<string, ScriptOutcome> = {}): ScriptHost {
    resetRendererScripts();
    const requested: HTMLScriptElement[] = [];
    const append = vi.spyOn(document.head, 'appendChild').mockImplementation(<T extends Node>(node: T): T => {
        if (node instanceof HTMLScriptElement) {
            requested.push(node);
            const outcome = outcomes[node.src] ?? 'load';
            queueMicrotask(() => node.dispatchEvent(new Event(outcome)));
        }
        return node;
    });

    return {
        requested,
        restore: () => {
            append.mockRestore();
            resetRendererScripts();
        },
    };
}

export const settle = async (): Promise<void> => {
    for (let pass = 0; pass < 10; pass += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        await flushPromises();
    }
};

export function mountPaymentRenderer(
    descriptor: PaymentDescriptorFixture,
    props: Record<string, unknown> = {},
) {
    return mount(PaymentMethodRenderer, {
        props: {
            code: 'gateway',
            title: 'Gateway',
            component: descriptor.component,
            scripts: descriptor.scripts,
            selected: true,
            config: {},
            customerData: {},
            ...props,
        },
    });
}
