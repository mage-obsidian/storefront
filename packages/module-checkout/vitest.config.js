// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath } from "node:url";
import { frameworkPath } from "../../tools/vitest/framework.js";

// Component unit tests for the checkout islands. The `Vendor_Module::path` import
// specifier is resolved by the engine's Vite plugins at build time; for tests we
// alias the foundation's cross-module dependencies to controllable local stubs so
// each repo tests itself in isolation (never pointing at the sibling repo): the
// customer-data bridge feeds the mini-cart its `cart` section, useCart records the
// qty/remove calls it delegates, and the shared Drawer is a slot passthrough. The
// real POST/section-reload behaviour is covered in module-storefront's tests.
export default defineConfig({
    plugins: [vue()],
    resolve: {
        alias: {
            "mage-obsidian/runtime": frameworkPath("packages/js-package-utils/src/runtime"),
            "MageObsidian_ModernFrontend::js/payload": frameworkPath(
                "packages/module-modern-frontend/src/view/frontend/web/js/payload.ts",
            ),
            "MageObsidian_ModernFrontend::js/safe-html": frameworkPath(
                "packages/module-modern-frontend/src/view/frontend/web/js/safe-html.ts",
            ),
            "MageObsidian_Storefront::form/Field": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/components/form/Field.vue", import.meta.url),
            ),
            "MageObsidian_Storefront::js/form-validation": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/form-validation.ts", import.meta.url),
            ),
            "MageObsidian_Checkout::js/minicart-contract": fileURLToPath(
                new URL("./src/view/frontend/web/js/minicart-contract.ts", import.meta.url),
            ),
            "MageObsidian_Checkout::js/minicart-shell": fileURLToPath(
                new URL("./src/view/frontend/web/js/minicart-shell.ts", import.meta.url),
            ),
            "MageObsidian_ModernFrontend::js/island-runtime": fileURLToPath(
                new URL("./src/Test/Js/stubs/island-runtime.ts", import.meta.url),
            ),
            "MageObsidian_Checkout::js/cart-queue": fileURLToPath(
                new URL("./src/view/frontend/web/js/cart-queue.ts", import.meta.url),
            ),
            "MageObsidian_Checkout::js/checkout-events": fileURLToPath(
                new URL("./src/view/frontend/web/js/checkout-events.ts", import.meta.url),
            ),
            "MageObsidian_Checkout::js/guest-checkout-gate": fileURLToPath(
                new URL("./src/view/frontend/web/js/guest-checkout-gate.ts", import.meta.url),
            ),
            "MageObsidian_ModernFrontend::elements/Icon": fileURLToPath(
                new URL("./src/Test/Js/stubs/Icon.vue", import.meta.url),
            ),
            "MageObsidian_Checkout::checkout/StepRail": fileURLToPath(
                new URL("./src/view/frontend/web/components/checkout/StepRail.vue", import.meta.url),
            ),
            "MageObsidian_Storefront::js/useValueFlash": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/useValueFlash.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/notifications": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/notifications.ts", import.meta.url),
            ),
            "MageObsidian_ModernFrontend::js/events": fileURLToPath(
                new URL("./src/Test/Js/stubs/events.ts", import.meta.url),
            ),
            "MageObsidian_ModernFrontend::js/activity": frameworkPath("packages/module-modern-frontend/src/view/frontend/web/js/activity.ts"),
            "MageObsidian_ModernFrontend::js/customer-data": fileURLToPath(
                new URL("./src/Test/Js/stubs/customerData.ts", import.meta.url),
            ),
            "MageObsidian_ModernFrontend::js/customer-sections": fileURLToPath(
                new URL("./src/Test/Js/stubs/customerData.ts", import.meta.url),
            ),
            "MageObsidian_ModernFrontend::js/derived": frameworkPath(
                "packages/module-modern-frontend/src/view/frontend/web/js/derived.ts",
            ),
            "MageObsidian_ModernFrontend::js/section-reactivity": frameworkPath(
                "packages/module-modern-frontend/src/view/frontend/web/js/section-reactivity.ts",
            ),
            "MageObsidian_Storefront::js/cart-contract": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/cart-contract.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/useCart": fileURLToPath(
                new URL("./src/Test/Js/stubs/useCart.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::elements/Drawer": fileURLToPath(
                new URL("./src/Test/Js/stubs/Drawer.vue", import.meta.url),
            ),
            "MageObsidian_Storefront::js/form-key-provider": fileURLToPath(
                new URL("./src/Test/Js/stubs/form-key-provider.ts", import.meta.url),
            ),
            // The shared-Pinia enabler is engine glue; stub it so store tests run
            // against a plain test Pinia. The checkout store/api are the real files.
            "MageObsidian_ModernFrontend::js/store": fileURLToPath(
                new URL("./src/Test/Js/stubs/store.ts", import.meta.url),
            ),
            "MageObsidian_Checkout::js/useCheckout": fileURLToPath(
                new URL("./src/view/frontend/web/js/useCheckout.ts", import.meta.url),
            ),
            // The checkout REST wrapper is the real file (the store drives it
            // through a mocked fetch); the foundation's address helper + form are
            // stubbed so this repo tests itself without the sibling.
            "MageObsidian_Checkout::js/renderer-source": fileURLToPath(
                new URL("./src/view/frontend/web/js/renderer-source.ts", import.meta.url),
            ),
            "MageObsidian_Checkout::js/useCheckoutApi": fileURLToPath(
                new URL("./src/view/frontend/web/js/useCheckoutApi.ts", import.meta.url),
            ),
            "MageObsidian_Checkout::js/private-section": fileURLToPath(
                new URL("./src/view/frontend/web/js/private-section.ts", import.meta.url),
            ),
            "MageObsidian_Checkout::js/pickup-carrier": fileURLToPath(
                new URL("./src/view/frontend/web/js/pickup-carrier.ts", import.meta.url),
            ),
            "MageObsidian_Checkout::js/tax-display": fileURLToPath(
                new URL("./src/view/frontend/web/js/tax-display.ts", import.meta.url),
            ),
            "MageObsidian_Checkout::js/useShippingEstimator": fileURLToPath(
                new URL("./src/view/frontend/web/js/useShippingEstimator.ts", import.meta.url),
            ),
            // The vendor's widget cannot load in a unit test; the stub records what
            // was mounted and dictates the token the store sends.
            "MageObsidian_Storefront::js/recaptcha": fileURLToPath(
                new URL("./src/Test/Js/stubs/recaptcha.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/session-messages": fileURLToPath(
                new URL("./src/Test/Js/stubs/session-messages.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/currency": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/currency.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/analytics-events": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/analytics-events.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/total-rows": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/total-rows.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::js/address": fileURLToPath(
                new URL("../module-storefront/src/view/frontend/web/js/address.ts", import.meta.url),
            ),
            "MageObsidian_Storefront::form/AddressForm": fileURLToPath(
                new URL("./src/Test/Js/stubs/AddressForm.vue", import.meta.url),
            ),
            "MageObsidian_Checkout::checkout/IdentificationStep": fileURLToPath(
                new URL("./src/view/frontend/web/components/checkout/IdentificationStep.vue", import.meta.url),
            ),
            "MageObsidian_Checkout::checkout/ShippingStep": fileURLToPath(
                new URL("./src/view/frontend/web/components/checkout/ShippingStep.vue", import.meta.url),
            ),
            "MageObsidian_Checkout::checkout/ShippingCarrierRenderer": fileURLToPath(
                new URL("./src/view/frontend/web/components/checkout/ShippingCarrierRenderer.vue", import.meta.url),
            ),
            "MageObsidian_Checkout::checkout/PaymentStep": fileURLToPath(
                new URL("./src/view/frontend/web/components/checkout/PaymentStep.vue", import.meta.url),
            ),
            "MageObsidian_Checkout::checkout/ReviewStep": fileURLToPath(
                new URL("./src/view/frontend/web/components/checkout/ReviewStep.vue", import.meta.url),
            ),
            "MageObsidian_Checkout::checkout/OnePageCheckout": fileURLToPath(
                new URL("./src/view/frontend/web/components/checkout/OnePageCheckout.vue", import.meta.url),
            ),
            "MageObsidian_Checkout::checkout/SavedAddressPicker": fileURLToPath(
                new URL("./src/view/frontend/web/components/checkout/SavedAddressPicker.vue", import.meta.url),
            ),
            "MageObsidian_Checkout::checkout/PaymentMethodRenderer": fileURLToPath(
                new URL("./src/view/frontend/web/components/checkout/PaymentMethodRenderer.vue", import.meta.url),
            ),
            "MageObsidian_Checkout::js/checkout-slots": fileURLToPath(
                new URL("./src/view/frontend/web/js/checkout-slots.ts", import.meta.url),
            ),
            "MageObsidian_Checkout::js/useCheckoutExtension": fileURLToPath(
                new URL("./src/view/frontend/web/js/useCheckoutExtension.ts", import.meta.url),
            ),
            "MageObsidian_Checkout::checkout/CheckoutSlot": fileURLToPath(
                new URL("./src/view/frontend/web/components/checkout/CheckoutSlot.vue", import.meta.url),
            ),
            "MageObsidian_Checkout::checkout/SlotBoundary": fileURLToPath(
                new URL("./src/view/frontend/web/components/checkout/SlotBoundary.vue", import.meta.url),
            ),
            "MageObsidian_Checkout::checkout/Agreements": fileURLToPath(
                new URL("./src/view/frontend/web/components/checkout/Agreements.vue", import.meta.url),
            ),
        },
    },
    test: {
        environment: "happy-dom",
        globals: true,
        setupFiles: ["src/Test/Js/setup-safe-html.ts"],
        include: ["src/view/frontend/web/**/*.test.{js,ts}"],
    },
});
