// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
/**
 * `useCheckout` — the checkout island's central state (a Pinia store so the step
 * components share one source of truth). It is seeded once from the server-primed
 * `CheckoutConfig` via `init()`, so the first paint (order summary + identity)
 * needs ZERO REST round-trips; the REST mutations (shipping rates, shipping
 * information, payment) layer on through the actions, which wrap the Vue-free
 * `createCheckoutApi` against Magento's native quote endpoints.
 */
import { ref, computed, watch } from 'vue';
import { defineStore } from 'pinia';
import { store } from 'mage-obsidian/runtime/store.ts';
import { ensureSharedPinia } from 'MageObsidian_ModernFrontend::js/store';
import { createCheckoutApi } from 'MageObsidian_Checkout::js/useCheckoutApi';
import {
    DEFAULT_TAX_DISPLAY,
    buildTotalRows,
    normalizeTaxDisplay,
    type TaxDisplayConfig,
    type TaxLabels,
    type TaxTotals,
} from 'MageObsidian_Checkout::js/tax-display';
import { useCustomerData } from 'MageObsidian_ModernFrontend::js/customer-data';
import { evictPrivateSection } from 'MageObsidian_Checkout::js/private-section';
import { bool, int, list, num, shape, text, type Decoded } from 'MageObsidian_ModernFrontend::js/payload';
import { emitAnalytics, type AnalyticsItem } from 'MageObsidian_Storefront::js/analytics-events';
import {
    customAttributesKey,
    defaultAddressRules,
    emptyAddress,
    missingFields,
    normalizeAddressRules,
    normalizeCustomAttributes,
    postcodeRequired,
    toRestAddress,
    type AddressData,
    type AddressRules,
} from 'MageObsidian_Storefront::js/address';
import { formatCurrency } from 'MageObsidian_Storefront::js/currency';
import {
    applyTotalRowPolicy,
    normalizeTotalRowPolicy,
    type TotalRowPolicyConfig,
} from 'MageObsidian_Storefront::js/total-rows';
import { resetToken, tokenFor } from 'MageObsidian_Storefront::js/recaptcha';
import events from 'MageObsidian_ModernFrontend::js/events';
import { MutationPhase } from 'mage-obsidian/runtime/mutationEvent.ts';
import {
    CHECKOUT_STEP_CHANGE_EVENT,
    CheckoutOperation,
    checkoutEvent,
    type CheckoutEvent,
} from 'MageObsidian_Checkout::js/checkout-events';

export interface CheckoutItemOption {
    label: string;
    value: string;
}

export interface CheckoutItem {
    id: number | string;
    name?: string;
    sku?: string;
    image?: string;
    qty?: number | string;
    rowTotal?: string;
    rowTotals?: Record<string, string>;
    options?: CheckoutItemOption[];
}

export interface ShippingMethod {
    carrier_code: string;
    method_code: string;
    carrier_title?: string;
    method_title?: string;
    amount?: number;
    price_excl_tax?: number;
    price_incl_tax?: number;
    available?: boolean;
    error_message?: string;
}

export interface ShippingRendererDescriptor {
    component: string;
    config: Record<string, unknown>;
}

export interface CarrierDestination {
    carrierCode: string;
    address: AddressData;
    extensionAttributes: Record<string, unknown>;
}

export interface PaymentMethod {
    code: string;
    title: string;
}

export interface PaymentScript {
    src: string;
    required: boolean;
    integrity?: string;
    reason?: string;
}

export interface PaymentRendererDescriptor {
    component: string;
    scripts?: PaymentScript[];
    placeOrderHeaders?: string[];
}

export interface PaymentMethodState {
    ready: boolean;
    reason: string;
    data: Record<string, unknown>;
    takesOver: boolean;
    headers?: Record<string, string>;
}

export interface PlaceOrderOptions {
    redirect?: boolean;
    allowTakeover?: boolean;
}

export interface QuoteMutationOptions {
    refresh?: boolean;
}

export const FREE_METHOD = 'free';

const RESERVED_HEADERS = new Set([
    'authorization',
    'proxy-authorization',
    'cookie',
    'host',
    'origin',
    'referer',
    'content-type',
    'content-length',
    'accept',
    'x-requested-with',
    'x-recaptcha',
]);
const HEADER_NAME = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

const emptyMethodState = (): PaymentMethodState => ({ ready: true, reason: '', data: {}, takesOver: false });

const addressFields = {
    prefix: text(''),
    firstname: text(''),
    middlename: text(''),
    lastname: text(''),
    suffix: text(''),
    company: text(''),
    street: list(text('')),
    city: text(''),
    region: text(''),
    regionId: int(null),
    postcode: text(''),
    countryId: text(''),
    telephone: text(''),
    fax: text(''),
    vatId: text(''),
    customAttributes: normalizeCustomAttributes,
};

const savedAddress = shape({
    ...addressFields,
    id: int(0),
    label: text(''),
    isDefaultShipping: bool(false),
});

export type SavedAddress = NonNullable<Decoded<typeof savedAddress>>;

export interface TotalSegment {
    code: string;
    title: string;
    value: number | null;
}

const agreement = shape({
    agreementId: int(0),
    mode: int(0),
    content: text(''),
    checkboxText: text(''),
    contentHeight: text(''),
});

export type Agreement = NonNullable<Decoded<typeof agreement>>;

const captchaConfig = shape({ sitekey: text('') });

const checkoutCartSection = shape({
    subtotalAmount: num(null),
    items: list(
        shape({
            item_id: text(''),
            product_id: text(''),
            product_sku: text(''),
            product_price_value: num(null),
        }),
    ),
});

function roundCheckoutMoney(value: number): number {
    return Math.round(value * 100) / 100;
}

function parseCheckoutMoney(raw: string): number {
    if (raw === '') {
        return 0;
    }
    const stripped = raw.replace(/<[^>]*>/g, '');
    const currencyCfg = store()?.currency;
    const decimal = currencyCfg?.decimalSymbol || '.';
    const group = currencyCfg?.groupSymbol || ',';
    const withoutGroup = group !== '' ? stripped.split(group).join('') : stripped;
    const normalized = decimal !== '.' ? withoutGroup.replace(decimal, '.') : withoutGroup;
    const match = normalized.match(/-?\d+(?:\.\d+)?/);
    const parsed = match ? Number(match[0]) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
}

export const AGREEMENT_MODE_MANUAL = 1;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const asRecordMap = (value: unknown): Record<string, Record<string, unknown>> => {
    if (!isRecord(value)) {
        return {};
    }
    const map: Record<string, Record<string, unknown>> = {};
    for (const [key, entry] of Object.entries(value)) {
        if (isRecord(entry)) {
            map[key] = entry;
        }
    }
    return map;
};

const asScripts = (value: unknown): PaymentScript[] => {
    const scripts: PaymentScript[] = [];
    for (const entry of Array.isArray(value) ? value : []) {
        if (!isRecord(entry) || typeof entry.src !== 'string' || entry.src.trim() === '') {
            continue;
        }
        const integrity = typeof entry.integrity === 'string' ? entry.integrity.trim() : '';
        const reason = typeof entry.reason === 'string' ? entry.reason.trim() : '';
        if (integrity === '' && reason === '') {
            continue;
        }
        scripts.push({
            src: entry.src.trim(),
            required: entry.required === true,
            ...(integrity !== '' ? { integrity } : { reason }),
        });
    }
    return scripts;
};

const asHeaderNames = (value: unknown): string[] =>
    (Array.isArray(value) ? value : []).filter(
        (name): name is string => typeof name === 'string' && HEADER_NAME.test(name),
    );

const asDescriptorMap = (value: unknown): Record<string, PaymentRendererDescriptor> => {
    const map: Record<string, PaymentRendererDescriptor> = {};
    for (const [code, entry] of Object.entries(asRecordMap(value))) {
        const component = typeof entry.component === 'string' ? entry.component.trim() : '';
        if (component === '') {
            continue;
        }
        const scripts = asScripts(entry.scripts);
        const placeOrderHeaders = asHeaderNames(entry.placeOrderHeaders);
        map[code] = {
            component,
            ...(scripts.length > 0 ? { scripts } : {}),
            ...(placeOrderHeaders.length > 0 ? { placeOrderHeaders } : {}),
        };
    }
    return map;
};

const asShippingDescriptorMap = (value: unknown): Record<string, ShippingRendererDescriptor> => {
    const map: Record<string, ShippingRendererDescriptor> = {};
    for (const [code, entry] of Object.entries(asRecordMap(value))) {
        const component = typeof entry.component === 'string' ? entry.component.trim() : '';
        if (component !== '') {
            map[code] = { component, config: isRecord(entry.config) ? entry.config : {} };
        }
    }
    return map;
};

interface QuoteTotals extends TaxTotals {
    grand_total?: number;
    total_segments?: TotalSegment[];
}

interface ShippingInformationResult {
    payment_methods?: PaymentMethod[];
    totals?: QuoteTotals;
}

const quoteShipping = shape({
    address: shape(addressFields),
    method: shape({ carrier_code: text(''), method_code: text('') }),
    email: text(''),
});

export type QuoteShipping = NonNullable<Decoded<typeof quoteShipping>>;

export const CheckoutStep = {
    Identification: 'identification',
    Shipping: 'shipping',
    Payment: 'payment',
    Review: 'review',
} as const;

export type CheckoutStep = (typeof CheckoutStep)[keyof typeof CheckoutStep];

// The fixed step order of the one-page flow.
export const STEPS: readonly CheckoutStep[] = Object.values(CheckoutStep);

export const CheckoutLayout = {
    Stepped: 'stepped',
    OnePage: 'onepage',
} as const;

export type CheckoutLayout = (typeof CheckoutLayout)[keyof typeof CheckoutLayout];

export const SHIPPING_SYNC_DEBOUNCE_MS = 400;

async function runFlow<Result>(
    operation: CheckoutOperation,
    payload: Record<string, unknown>,
    run: () => Promise<Result>,
    failed: (result: Result) => boolean,
): Promise<Result | null> {
    const request = await events.dispatch(checkoutEvent(operation, MutationPhase.Before), {
        operation,
        cancelled: false,
        payload,
    } satisfies CheckoutEvent);
    if (request.cancelled) {
        return null;
    }

    const result = await run();
    await events.dispatch(checkoutEvent(operation, MutationPhase.After), { ...request, result });
    if (failed(result)) {
        await events.dispatch(checkoutEvent(operation, MutationPhase.Failed), { ...request, result });
    }
    return result;
}

ensureSharedPinia();

const RECAPTCHA_FORM = 'place_order';
const COUPON_RECAPTCHA_FORM = 'coupon_code';
const PAYMENT_ROOT_FIELDS = ['po_number'];

function paymentPayload(method: string, data: Record<string, unknown>): Record<string, unknown> {
    const payload: Record<string, unknown> = { method };
    const additional: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) {
        if (PAYMENT_ROOT_FIELDS.includes(key)) {
            payload[key] = value;
        } else {
            additional[key] = value;
        }
    }
    if (Object.keys(additional).length > 0) {
        payload.additional_data = additional;
    }
    return payload;
}

export const useCheckout = defineStore('mageObsidianCheckout', () => {
    const step = ref<CheckoutStep>(CheckoutStep.Identification);
    const furthestStepIndex = ref(0);
    // Presentation layout the island renders with: 'stepped' (the wizard) or
    // 'onepage'. Domain logic is layout-agnostic; only the components read this.
    const layout = ref<CheckoutLayout>(CheckoutLayout.Stepped);
    const isLoggedIn = ref(false);
    const email = ref('');
    const items = ref<CheckoutItem[]>([]);
    const subtotal = ref('');
    const grandTotal = ref('');
    const currencyFormat = ref('');
    const currencyCode = ref('');

    const statesRequired = ref<string[]>([]);
    const addressRules = ref<AddressRules>(defaultAddressRules());
    const shippingAddress = ref<AddressData>(emptyAddress());
    const savedAddresses = ref<SavedAddress[]>([]);
    const selectedAddressId = ref<number | null>(null);
    const selectedBillingAddressId = ref<number | null>(null);
    const saveAddress = ref(true);
    const shippingMethods = ref<ShippingMethod[]>([]);
    const selectedMethod = ref<ShippingMethod | null>(null);
    const paymentMethods = ref<PaymentMethod[]>([]);
    const paymentRenderers = ref<Record<string, PaymentRendererDescriptor>>({});
    const shippingRenderers = ref<Record<string, ShippingRendererDescriptor>>({});
    const carrierDestination = ref<CarrierDestination | null>(null);
    const paymentConfig = ref<Record<string, Record<string, unknown>>>({});
    const methodState = ref<Record<string, PaymentMethodState>>({});
    const withdrawnMethods = ref<string[]>([]);
    const paymentData = ref<Record<string, Record<string, unknown>>>({});
    const extensionConfig = ref<Record<string, Record<string, unknown>>>({});
    const loadingRates = ref(false);
    const ratesRequested = ref(false);
    const savingShipping = ref(false);
    const error = ref('');

    const billingAddress = ref<AddressData>(emptyAddress());
    const sameAsShipping = ref(true);
    const selectedPayment = ref('');
    const totalSegments = ref<TotalSegment[]>([]);
    const quoteTotals = ref<QuoteTotals>({});
    const taxDisplay = ref<TaxDisplayConfig>({ ...DEFAULT_TAX_DISPLAY });
    const taxLabels = ref<TaxLabels>({});
    const totalRowPolicy = ref<TotalRowPolicyConfig>(normalizeTotalRowPolicy(null));
    const couponCode = ref('');
    const appliedCoupon = ref('');
    const couponError = ref('');
    const placingOrder = ref(false);
    const orderError = ref('');
    const successUrl = ref('');

    const guestCheckout = ref(true);
    const guestCheckoutLogin = ref(false);
    const displayBillingOnPayment = ref(true);
    const maxSummaryItems = ref(10);
    const agreementsEnabled = ref(false);
    const agreements = ref<Agreement[]>([]);
    const acceptedAgreements = ref<Array<number | string>>([]);
    const reCaptcha = ref<Record<string, unknown> | null>(null);
    const couponReCaptcha = ref<Record<string, unknown> | null>(null);

    let publicSeeded = false;
    let restBaseUrl = '';
    let defaultCountry = '';
    let api: ReturnType<typeof createCheckoutApi> | null = null;
    const ready = ref(false);

    function requireApi(): ReturnType<typeof createCheckoutApi> {
        if (!api) {
            throw new Error('The checkout API is not initialised.');
        }
        return api;
    }

    function requireSelectedMethod(): ShippingMethod {
        if (!selectedMethod.value) {
            throw new Error('No shipping method is selected.');
        }
        return selectedMethod.value;
    }

    const persistedSignature = ref('');
    const shippingSyncPending = ref(false);
    const shippingSaved = ref(false);
    const shippingTouched = ref(false);
    let ratedSignature = '';
    let syncTimer: ReturnType<typeof setTimeout> | undefined;
    let quoteQueue: Promise<void> = Promise.resolve();
    let beginCheckoutEmitted = false;
    let lastEmittedPayment = '';

    function displayCurrency(): string {
        return currencyCode.value || store()?.currency.code || '';
    }

    function buildAnalyticsItems(): AnalyticsItem[] {
        const cartDecoded = checkoutCartSection(useCustomerData().section('cart'));
        const cartByItemId = new Map<string, { product_id: string; product_sku: string; product_price_value: number | null }>();
        const cartBySku = new Map<string, { product_id: string; product_sku: string; product_price_value: number | null }>();
        for (const entry of cartDecoded?.items ?? []) {
            if (entry.item_id !== '') {
                cartByItemId.set(entry.item_id, entry);
            }
            if (entry.product_sku !== '') {
                cartBySku.set(entry.product_sku, entry);
            }
        }

        return items.value.map((item, index) => {
            const qty = Math.max(1, Number(item.qty) || 1);
            const matched =
                cartByItemId.get(String(item.id)) ??
                (item.sku ? cartBySku.get(item.sku) : undefined);
            const rawItem = item as CheckoutItem & { price?: string | number; priceValue?: number };
            let price = 0;
            if (typeof rawItem.priceValue === 'number' && Number.isFinite(rawItem.priceValue)) {
                price = roundCheckoutMoney(rawItem.priceValue);
            } else if (matched?.product_price_value !== null && matched?.product_price_value !== undefined) {
                price = roundCheckoutMoney(matched.product_price_value);
            } else if (typeof rawItem.price === 'number' && Number.isFinite(rawItem.price)) {
                price = roundCheckoutMoney(rawItem.price);
            } else if (typeof rawItem.price === 'string' && rawItem.price !== '') {
                price = roundCheckoutMoney(parseCheckoutMoney(rawItem.price));
            } else if (typeof item.rowTotal === 'string' && item.rowTotal !== '') {
                price = roundCheckoutMoney(parseCheckoutMoney(item.rowTotal) / qty);
            }

            const variantParts = (item.options ?? [])
                .map((opt) => String(opt.value ?? '').trim())
                .filter((val) => val !== '');
            const id = matched?.product_id || String(item.id);
            const sku = item.sku || matched?.product_sku || id;

            return {
                id,
                sku,
                name: item.name ?? '',
                price,
                quantity: qty,
                index,
                ...(variantParts.length > 0 ? { variant: variantParts.join(' / ') } : {}),
            };
        });
    }

    function resolveCheckoutValue(analyticsItems: AnalyticsItem[]): number {
        if (typeof quoteTotals.value.grand_total === 'number' && Number.isFinite(quoteTotals.value.grand_total)) {
            return roundCheckoutMoney(quoteTotals.value.grand_total);
        }
        if (grandTotal.value !== '') {
            const parsedGrand = parseCheckoutMoney(grandTotal.value);
            if (parsedGrand > 0) {
                return roundCheckoutMoney(parsedGrand);
            }
        }
        if (subtotal.value !== '') {
            const parsedSub = parseCheckoutMoney(subtotal.value);
            if (parsedSub > 0) {
                return roundCheckoutMoney(parsedSub);
            }
        }
        return roundCheckoutMoney(
            analyticsItems.reduce((sum, entry) => sum + entry.price * entry.quantity, 0),
        );
    }

    function emitBeginCheckoutIfReady(): void {
        if (beginCheckoutEmitted) {
            return;
        }
        const currency = displayCurrency();
        if (currency === '' || items.value.length === 0) {
            return;
        }
        const analyticsItems = buildAnalyticsItems();
        if (analyticsItems.length === 0) {
            return;
        }
        beginCheckoutEmitted = true;
        void emitAnalytics('analytics:begin_checkout', {
            currency,
            value: resolveCheckoutValue(analyticsItems),
            ...(appliedCoupon.value !== '' ? { coupon: appliedCoupon.value } : {}),
            items: analyticsItems,
        });
    }

    async function emitShippingInfo(method: ShippingMethod): Promise<void> {
        const currency = displayCurrency();
        if (currency === '' || items.value.length === 0) {
            return;
        }
        const analyticsItems = buildAnalyticsItems();
        if (analyticsItems.length === 0) {
            return;
        }
        const titles = [method.carrier_title, method.method_title].filter(
            (part): part is string => typeof part === 'string' && part.trim() !== '',
        );
        const shippingTier =
            titles.length > 0
                ? titles.join(' - ')
                : `${method.carrier_code}_${method.method_code}`;
        if (shippingTier === '' || shippingTier === '_') {
            return;
        }
        await emitAnalytics('analytics:add_shipping_info', {
            currency,
            value: resolveCheckoutValue(analyticsItems),
            shippingTier,
            ...(appliedCoupon.value !== '' ? { coupon: appliedCoupon.value } : {}),
            items: analyticsItems,
        });
    }

    async function emitPaymentInfo(code: string): Promise<void> {
        if (code === '' || code === lastEmittedPayment) {
            return;
        }
        const currency = displayCurrency();
        if (currency === '' || items.value.length === 0) {
            return;
        }
        const analyticsItems = buildAnalyticsItems();
        if (analyticsItems.length === 0) {
            return;
        }
        lastEmittedPayment = code;
        await emitAnalytics('analytics:add_payment_info', {
            currency,
            value: resolveCheckoutValue(analyticsItems),
            paymentType: code,
            ...(appliedCoupon.value !== '' ? { coupon: appliedCoupon.value } : {}),
            items: analyticsItems,
        });
    }

    /**
     * Seed the store-scoped half. Leaves the store unready on purpose: nothing
     * here says anything about this shopper's cart. Guarded against HMR re-mounts.
     */
    function initPublic(config: Record<string, any>): void {
        if (publicSeeded) {
            return;
        }
        publicSeeded = true;
        const cfg = config || {};
        layout.value = cfg.layoutMode === 'onepage' ? 'onepage' : 'stepped';
        if (typeof cfg.currencyCode === 'string' && cfg.currencyCode.trim() !== '') {
            currencyCode.value = cfg.currencyCode.trim();
        }
        successUrl.value = cfg.successUrl || '';
        restBaseUrl = cfg.restBaseUrl || '';
        defaultCountry = cfg.defaultCountry || '';
        statesRequired.value = Array.isArray(cfg.statesRequired) ? (cfg.statesRequired as string[]) : [];
        addressRules.value = normalizeAddressRules(cfg.addressFields);
        shippingAddress.value = blankAddress();
        billingAddress.value = blankAddress();
        guestCheckout.value = cfg.guestCheckout !== false;
        guestCheckoutLogin.value = !!cfg.guestCheckoutLogin;
        taxDisplay.value = normalizeTaxDisplay(cfg.taxDisplay);
        totalRowPolicy.value = normalizeTotalRowPolicy(cfg.totalRowPolicy);
        displayBillingOnPayment.value = cfg.displayBillingOnPayment !== false;
        if (typeof cfg.maxSummaryItems === 'number' && cfg.maxSummaryItems > 0) {
            maxSummaryItems.value = cfg.maxSummaryItems;
        }
        const agreementsCfg = cfg.agreements || {};
        agreementsEnabled.value = !!agreementsCfg.enabled;
        agreements.value = list(agreement)(agreementsCfg.items);
        paymentRenderers.value = asDescriptorMap(cfg.paymentRenderers);
        shippingRenderers.value = asShippingDescriptorMap(cfg.shippingRenderers);
        withdrawnMethods.value = Array.isArray(cfg.withdrawnMethods) ? (cfg.withdrawnMethods as string[]) : [];
        paymentConfig.value = asRecordMap(cfg.payment);
        const captcha = captchaConfig(cfg.recaptcha);
        reCaptcha.value = captcha?.sitekey ? captcha : null;
        const couponCaptcha = captchaConfig(cfg.couponRecaptcha);
        couponReCaptcha.value = couponCaptcha?.sitekey ? couponCaptcha : null;
    }

    /**
     * Apply the customer/quote-scoped half. Called more than once by design — the
     * section reloads after every cart mutation — so only the first delivery
     * seeds identity; later ones refresh the summary without discarding what the
     * shopper has typed.
     */
    function applyPrivate(data: Record<string, any>): void {
        const d = data || {};
        const quote = d.quote || {};
        extensionConfig.value = asRecordMap(d.extensions);
        items.value = Array.isArray(quote.items) ? quote.items : [];
        subtotal.value = quote.subtotal || '';
        grandTotal.value = quote.grandTotal || '';
        const contextCurrency =
            typeof d.context?.currencyCode === 'string'
                ? d.context.currencyCode.trim()
                : typeof d.currencyCode === 'string'
                  ? d.currencyCode.trim()
                  : '';
        if (contextCurrency !== '') {
            currencyCode.value = contextCurrency;
        }

        if (ready.value) {
            emitBeginCheckoutIfReady();
            return;
        }

        isLoggedIn.value = !!d.isLoggedIn;
        email.value = d.customerEmail || email.value;
        currencyFormat.value = d.currencyFormat || '';
        paymentData.value = asRecordMap(d.paymentData);
        api = createCheckoutApi({
            restBaseUrl,
            isLoggedIn: isLoggedIn.value,
            maskedCartId: d.maskedCartId || '',
        });
        savedAddresses.value = list(savedAddress)(d.addresses);
        if (!restoreShipping(quoteShipping(d.shipping))) {
            const preferred = savedAddresses.value.find((a) => a.isDefaultShipping) ?? savedAddresses.value[0];
            if (preferred) {
                selectAddress(preferred.id);
            }
        }
        ready.value = true;
        emitBeginCheckoutIfReady();
        if (email.value !== '') {
            enterStep(CheckoutStep.Shipping);
        }
    }

    function restoreShipping(shipping?: QuoteShipping | null): boolean {
        const held = shipping?.address;
        if (!held || (held.countryId ?? '') === '') {
            return false;
        }
        if (carrierOwned(shipping?.method?.carrier_code ?? '')) {
            return false;
        }

        shippingAddress.value = { ...blankAddress(), ...held, street: padStreet(held.street) };
        selectedAddressId.value =
            savedAddresses.value.find((a) => addressKey(a) === addressKey(shippingAddress.value))?.id ?? null;

        const heldEmail = shipping?.email ?? '';
        if (!isLoggedIn.value && heldEmail !== '') {
            email.value = heldEmail;
        }
        const method = shipping?.method;
        if (method && method.carrier_code !== '') {
            selectedMethod.value = { carrier_code: method.carrier_code, method_code: method.method_code };
        }
        return true;
    }

    function blankAddress(): AddressData {
        return emptyAddress(defaultCountry, addressRules.value.streetLines);
    }

    function padStreet(lines: string[] | undefined): string[] {
        const street = [...(lines ?? [])];
        while (street.length < addressRules.value.streetLines) {
            street.push('');
        }
        return street;
    }

    /** Copies rather than references: AddressForm writes into `street` in place. */
    function selectAddress(id: number | null): void {
        selectedAddressId.value = id;
        const saved = id === null ? undefined : savedAddresses.value.find((a) => a.id === id);
        if (!saved) {
            selectedAddressId.value = null;
            shippingAddress.value = blankAddress();
            return;
        }

        shippingAddress.value = copyOf(saved);
    }

    function selectBillingAddress(id: number | null): void {
        const saved = id === null ? undefined : savedAddresses.value.find((a) => a.id === id);
        selectedBillingAddressId.value = saved ? saved.id : null;
        billingAddress.value = saved ? copyOf(saved) : blankAddress();
    }

    function copyOf(saved: SavedAddress): AddressData {
        return {
            prefix: saved.prefix || '',
            firstname: saved.firstname || '',
            middlename: saved.middlename || '',
            lastname: saved.lastname || '',
            suffix: saved.suffix || '',
            company: saved.company || '',
            street: padStreet(saved.street),
            city: saved.city || '',
            region: saved.region || '',
            regionId: saved.regionId ?? null,
            postcode: saved.postcode || '',
            countryId: saved.countryId || defaultCountry,
            telephone: saved.telephone || '',
            fax: saved.fax || '',
            vatId: saved.vatId || '',
            ...(Object.keys(saved.customAttributes ?? {}).length > 0
                ? { customAttributes: { ...saved.customAttributes } }
                : {}),
        };
    }

    /** Seed both halves from one inlined payload (the uncached path). */
    function init(config: Record<string, any>): void {
        initPublic(config);
        applyPrivate(config);
    }

    /**
     * Drop everything `setShippingInformation` gave us. `shippingSaved` goes with
     * it: without that, re-entering the very same address would match the
     * persisted signature, skip the write, and never bring the methods back.
     */
    function clearPayment(): void {
        paymentMethods.value = [];
        selectedPayment.value = '';
        methodState.value = {};
        shippingSaved.value = false;
        lastEmittedPayment = '';
    }

    function clearRates(): void {
        shippingMethods.value = [];
        selectedMethod.value = null;
        carrierDestination.value = null;
        ratesRequested.value = false;
        ratedSignature = '';
        error.value = '';
        clearPayment();
    }

    const settled = (): void => undefined;

    function runQuoteMutation<T>(task: () => Promise<T>, options: QuoteMutationOptions = {}): Promise<T> {
        const run = quoteQueue.then(async () => {
            const result = await task();
            if (options.refresh === true) {
                await refreshQuoteNow();
            }
            return result;
        });
        quoteQueue = run.then(settled, settled);

        return run;
    }

    async function waitForQuoteMutations(): Promise<void> {
        let tail: Promise<void>;
        do {
            tail = quoteQueue;
            await tail;
        } while (tail !== quoteQueue);
    }

    async function shippingSyncPass(withEstimate: boolean): Promise<void> {
        if (!rateReady.value) {
            return;
        }
        const signature = addressKey(shippingAddress.value);
        if (withEstimate && signature !== ratedSignature) {
            if (!(await estimateShipping())) {
                return;
            }
            ratedSignature = signature;
        }
        if (!addressComplete.value || !emailReady.value || selectedMethod.value === null) {
            return;
        }
        if (destinationPending.value) {
            return;
        }
        if (!shippingUnsaved.value) {
            return;
        }
        await saveShippingNow();
    }

    function runShippingSync(withEstimate: boolean): Promise<void> {
        return runQuoteMutation(async (): Promise<void> => {
            try {
                await shippingSyncPass(withEstimate);
            } finally {
                if (syncTimer === undefined) {
                    shippingSyncPending.value = false;
                }
            }
        });
    }

    function scheduleShippingSync(): void {
        clearTimeout(syncTimer);
        shippingSyncPending.value = true;
        syncTimer = setTimeout(() => {
            syncTimer = undefined;
            void runShippingSync(true);
        }, SHIPPING_SYNC_DEBOUNCE_MS);
    }

    function cancelShippingSync(): void {
        clearTimeout(syncTimer);
        syncTimer = undefined;
        shippingSyncPending.value = false;
    }

    async function flushShippingSync(): Promise<boolean> {
        cancelShippingSync();
        await runShippingSync(false);

        return !shippingDirty.value;
    }

    function enterStep(key: CheckoutStep): void {
        step.value = key;
        furthestStepIndex.value = Math.max(furthestStepIndex.value, STEPS.indexOf(key));
    }

    /** Move to a known step. */
    function goToStep(key: string): void {
        if (!STEPS.includes(key as CheckoutStep) || key === step.value) {
            return;
        }
        const from = step.value;
        enterStep(key as CheckoutStep);
        void events.dispatch(CHECKOUT_STEP_CHANGE_EVENT, { from, to: step.value });
        if (step.value === CheckoutStep.Review && selectedPayment.value !== '') {
            void emitPaymentInfo(selectedPayment.value);
        }
    }

    /** Record the guest email and advance to the shipping step. */
    function setEmail(value: string): void {
        email.value = value;
        goToStep(CheckoutStep.Shipping);
    }

    /**
     * Whether the email is free of an existing account (native
     * `customers/isEmailAvailable`). A check failure never blocks the guest, so
     * it degrades to "available".
     */
    async function checkEmailAvailable(value: string): Promise<boolean> {
        if (!api || !guestCheckoutLogin.value) {
            return true;
        }
        try {
            return (await api.isEmailAvailable(value)) !== false;
        } catch {
            return true;
        }
    }

    /**
     * Fetch the shipping rates for the current address from the native
     * estimate-shipping-methods endpoint, keeping only the available ones and
     * pre-selecting the first when nothing is chosen yet.
     */
    async function estimateShipping(): Promise<boolean> {
        if (!api) {
            return false;
        }
        return (
            (await runFlow(
                CheckoutOperation.EstimateShipping,
                { address: shippingAddress.value },
                doEstimateShipping,
                (ok) => !ok,
            )) ?? false
        );
    }

    async function doEstimateShipping(): Promise<boolean> {
        loadingRates.value = true;
        ratesRequested.value = true;
        error.value = '';
        try {
            const rest = toRestAddress(shippingAddress.value);
            const rates = (await requireApi().estimateShippingMethods(rest)) as ShippingMethod[];
            shippingMethods.value = (Array.isArray(rates) ? rates : []).filter((r) => r.available !== false);
            if (shippingMethods.value.length > 0 && !methodInList(selectedMethod.value)) {
                selectedMethod.value =
                    shippingMethods.value.find((r) => !carrierOwned(r.carrier_code)) ?? shippingMethods.value[0];
            }
            return true;
        } catch (e) {
            error.value = e instanceof Error ? e.message : String(e);
            shippingMethods.value = [];
            return false;
        } finally {
            loadingRates.value = false;
        }
    }

    /** Choose a shipping method by carrier+method code. */
    function selectMethod(method: ShippingMethod): void {
        selectedMethod.value = method;
        if (carrierDestination.value !== null && carrierDestination.value.carrierCode !== method.carrier_code) {
            carrierDestination.value = null;
        }
    }

    function setCarrierDestination(destination: CarrierDestination | null): void {
        carrierDestination.value = destination;
    }

    function withdrawShippingRenderer(code: string): void {
        const { [code]: dropped, ...rest } = shippingRenderers.value;
        void dropped;
        shippingRenderers.value = rest;
        if (carrierDestination.value?.carrierCode === code) {
            carrierDestination.value = null;
        }
        shippingMethods.value = shippingMethods.value.filter((method) => method.carrier_code !== code);
        if (selectedMethod.value?.carrier_code === code) {
            selectedMethod.value = shippingMethods.value[0] ?? null;
        }
    }

    function carrierOwned(code: string): boolean {
        return code !== '' && shippingRenderers.value[code] !== undefined;
    }

    /**
     * Persist the shipping address + method via the native shipping-information
     * endpoint. On success it stores the returned payment methods + totals (for
     * the payment step) and advances. The guest billing address mirrors shipping
     * until the payment step lets the shopper change it.
     */
    function saveShipping(): Promise<boolean> {
        return runQuoteMutation(saveShippingNow);
    }

    async function saveShippingNow(): Promise<boolean> {
        if (!api || !selectedMethod.value) {
            return false;
        }
        return (
            (await runFlow(
                CheckoutOperation.SaveShipping,
                { address: shippingAddress.value, method: selectedMethod.value },
                doSaveShipping,
                (ok) => !ok,
            )) ?? false
        );
    }

    async function doSaveShipping(): Promise<boolean> {
        savingShipping.value = true;
        error.value = '';
        const signature = shippingSignature.value;
        try {
            const extra = isLoggedIn.value ? {} : { email: email.value };
            const destination = carrierDestination.value;
            const result = (await requireApi().setShippingInformation({
                shipping_address: destination
                    ? {
                          ...toRestAddress(destination.address, extra),
                          extension_attributes: destination.extensionAttributes,
                      }
                    : toRestAddress(shippingAddress.value, {
                          ...extra,
                          ...(canSaveAddress.value ? { saveInAddressBook: saveAddress.value } : {}),
                      }),
                billing_address: toRestAddress(shippingAddress.value, extra),
                shipping_carrier_code: requireSelectedMethod().carrier_code,
                shipping_method_code: requireSelectedMethod().method_code,
            })) as ShippingInformationResult;
            paymentMethods.value = result.payment_methods ?? [];
            if (offeredMethods.value.length > 0 && !selectedPayment.value) {
                selectedPayment.value = offeredMethods.value[0].code;
            }
            captureTotals(result.totals);
            persistedSignature.value = signature;
            shippingSaved.value = true;
            shippingTouched.value = true;
            await emitShippingInfo(requireSelectedMethod());
            goToStep(CheckoutStep.Payment);
            return true;
        } catch (e) {
            error.value = e instanceof Error ? e.message : String(e);
            return false;
        } finally {
            savingShipping.value = false;
        }
    }

    function rendererFor(code: string): PaymentRendererDescriptor | null {
        return paymentRenderers.value[code] ?? null;
    }

    function configFor(code: string): Record<string, unknown> {
        return paymentConfig.value[code] ?? {};
    }

    function withdrawMethod(code: string): void {
        if (code !== '' && !withdrawnMethods.value.includes(code)) {
            withdrawnMethods.value = [...withdrawnMethods.value, code];
        }
        forgetMethodState(code);
    }

    function dataFor(code: string): Record<string, unknown> {
        return paymentData.value[code] ?? {};
    }

    function stateFor(code: string): PaymentMethodState {
        return methodState.value[code] ?? emptyMethodState();
    }

    function declareMethodState(code: string, patch: Partial<PaymentMethodState>): void {
        if (code === '') {
            return;
        }
        methodState.value = { ...methodState.value, [code]: { ...stateFor(code), ...patch } };
    }

    function forgetMethodState(code: string): void {
        const { [code]: dropped, ...rest } = methodState.value;
        void dropped;
        methodState.value = rest;
    }

    function selectPayment(code: string): void {
        if (code !== '' && withdrawnMethods.value.includes(code)) {
            return;
        }
        selectedPayment.value = code;
        if (layout.value === CheckoutLayout.OnePage && shippingSaved.value && code !== '') {
            void emitPaymentInfo(code);
        }
    }

    function syncSelectedPaymentMethod(code: string): Promise<void> {
        if (!api || code === '' || step.value !== CheckoutStep.Payment) {
            return Promise.resolve();
        }
        return runQuoteMutation(async (): Promise<void> => {
            const payload = paymentPayload(code, stateFor(code).data);
            try {
                await requireApi().setSelectedPaymentMethod(payload);
                await refreshTotalsNow();
                await emitPaymentInfo(code);
            } catch {
                // A method the cart cannot carry yet (an incomplete address, a
                // renderer still gathering its data) leaves the summary as it was;
                // place order reports the real reason.
            }
        });
    }

    function toggleAgreement(agreementId: number | string): void {
        const index = acceptedAgreements.value.indexOf(agreementId);
        if (index === -1) {
            acceptedAgreements.value = [...acceptedAgreements.value, agreementId];
        } else {
            acceptedAgreements.value = acceptedAgreements.value.filter((id) => id !== agreementId);
        }
    }

    async function applyCoupon(code: string): Promise<boolean> {
        if (!api || code.trim() === '') {
            return false;
        }
        return runQuoteMutation(
            async () =>
                (await runFlow(
                    CheckoutOperation.ApplyCoupon,
                    { code: code.trim() },
                    () => doApplyCoupon(code),
                    (ok) => !ok,
                )) ?? false,
        );
    }

    async function doApplyCoupon(code: string): Promise<boolean> {
        couponError.value = '';
        try {
            await requireApi().applyCoupon(code.trim(), (await tokenFor(COUPON_RECAPTCHA_FORM)) ?? '');
            appliedCoupon.value = code.trim();
            couponCode.value = '';
            await refreshQuoteNow();
            return true;
        } catch (e) {
            couponError.value = e instanceof Error ? e.message : String(e);
            return false;
        } finally {
            resetToken(COUPON_RECAPTCHA_FORM);
        }
    }

    async function removeCoupon(): Promise<boolean> {
        if (!api) {
            return false;
        }
        return runQuoteMutation(
            async () => (await runFlow(CheckoutOperation.RemoveCoupon, {}, doRemoveCoupon, (ok) => !ok)) ?? false,
        );
    }

    async function doRemoveCoupon(): Promise<boolean> {
        couponError.value = '';
        try {
            await requireApi().removeCoupon();
            appliedCoupon.value = '';
            await refreshQuoteNow();
            return true;
        } catch (e) {
            couponError.value = e instanceof Error ? e.message : String(e);
            return false;
        }
    }

    function refreshTotals(): Promise<void> {
        return runQuoteMutation(refreshTotalsNow);
    }

    function refreshQuote(): Promise<void> {
        return runQuoteMutation(refreshQuoteNow);
    }

    async function refreshTotalsNow(): Promise<void> {
        if (!api) {
            return;
        }
        try {
            captureTotals((await api.getTotals()) as QuoteTotals);
        } catch {
            // Keep the last known totals on a transient failure.
        }
    }

    async function refreshQuoteNow(): Promise<void> {
        if (!api) {
            return;
        }
        let information: ShippingInformationResult | null = null;
        try {
            information = (await api.getPaymentInformation()) as ShippingInformationResult | null;
        } catch {
            information = null;
        }
        if (information !== null && shippingSaved.value && Array.isArray(information.payment_methods)) {
            paymentMethods.value = information.payment_methods;
        }
        if (information?.totals) {
            captureTotals(information.totals);
        } else {
            await refreshTotalsNow();
        }
        selectFreeWhenNothingToPay();
    }

    function selectFreeWhenNothingToPay(): void {
        const total = quoteTotals.value.grand_total;
        if (typeof total !== 'number' || total > 0 || selectedPayment.value === FREE_METHOD) {
            return;
        }
        if (offeredMethods.value.some((method) => method.code === FREE_METHOD)) {
            selectedPayment.value = FREE_METHOD;
        }
    }

    async function placeOrder(options: PlaceOrderOptions = {}): Promise<number | null> {
        const redirect = options?.redirect !== false;
        const allowTakeover = options?.allowTakeover === true;
        if (!api) {
            return null;
        }
        await waitForQuoteMutations();
        if (selectedPayment.value === '' || !allRequiredAccepted.value) {
            return null;
        }
        const available = allowTakeover ? selectedPayment.value !== '' : placeOrderAvailable.value;
        if (!available || !selectedMethodReady.value) {
            orderError.value = selectedMethodBlocker.value;
            return null;
        }
        if (billingIncomplete.value) {
            orderError.value = 'The billing address is missing required details.';
            return null;
        }
        if (!(await flushShippingSync())) {
            orderError.value = error.value;
            return null;
        }
        await waitForQuoteMutations();
        return (
            (await runFlow(
                CheckoutOperation.PlaceOrder,
                { payment: selectedPayment.value },
                () => doPlaceOrder(redirect),
                (orderId) => orderId === null,
            )) ?? null
        );
    }

    function buildPaymentInformation(): Record<string, unknown> {
        const source = sameAsShipping.value ? shippingAddress.value : billingAddress.value;
        const billing = toRestAddress(source, isLoggedIn.value ? {} : { email: email.value });
        if (!sameAsShipping.value && selectedBillingAddressId.value !== null) {
            billing.customer_address_id = selectedBillingAddressId.value;
        }
        const paymentMethod = paymentPayload(selectedPayment.value, stateFor(selectedPayment.value).data);
        if (agreementsEnabled.value && acceptedAgreements.value.length > 0) {
            paymentMethod.extension_attributes = {
                agreement_ids: acceptedAgreements.value.map((id) => String(id)),
            };
        }
        const payload: Record<string, unknown> = {
            paymentMethod,
            billingAddress: billing,
        };
        if (!isLoggedIn.value) {
            payload.email = email.value;
        }
        return payload;
    }

    function placeOrderHeaders(code: string): Record<string, string> {
        const declared = rendererFor(code)?.placeOrderHeaders ?? [];
        const allowed = new Set(declared.map((name) => name.toLowerCase()));
        const headers: Record<string, string> = {};
        for (const [name, value] of Object.entries(stateFor(code).headers ?? {})) {
            const key = name.toLowerCase();
            if (
                HEADER_NAME.test(name) &&
                allowed.has(key) &&
                !RESERVED_HEADERS.has(key) &&
                typeof value === 'string' &&
                !/[\r\n]/.test(value)
            ) {
                headers[name] = value;
            }
        }
        return headers;
    }

    async function savePaymentInformation(): Promise<boolean> {
        if (!api || selectedPayment.value === '') {
            return false;
        }
        await waitForQuoteMutations();
        if (billingIncomplete.value) {
            orderError.value = 'The billing address is missing required details.';
            return false;
        }
        if (!(await flushShippingSync())) {
            orderError.value = error.value;
            return false;
        }
        return runQuoteMutation(async (): Promise<boolean> => {
            orderError.value = '';
            try {
                await requireApi().setPaymentInformation(buildPaymentInformation(), placeOrderHeaders(selectedPayment.value));
                return true;
            } catch (e) {
                orderError.value = e instanceof Error ? e.message : String(e);
                return false;
            }
        });
    }

    async function doPlaceOrder(redirect: boolean): Promise<number | null> {
        placingOrder.value = true;
        orderError.value = '';
        try {
            const payload = buildPaymentInformation();
            await emitPaymentInfo(selectedPayment.value);
            // The platform validates the place-order challenge on the REST
            // call itself; an empty token means the store configured none.
            const orderId = (await requireApi().placeOrder(
                payload,
                (await tokenFor(RECAPTCHA_FORM)) ?? '',
                placeOrderHeaders(selectedPayment.value),
            )) as number;
            // REST place-order does not bump the section version cookie, so the
            // cart badge would stay stale; force a refresh before leaving.
            try {
                await useCustomerData().reload(['cart'], { force: true });
            } catch {
                // Non-fatal: the cart page would still reconcile on next load.
            }
            evictPrivateSection();
            if (redirect && successUrl.value !== '') {
                window.location.assign(successUrl.value);
            }
            return orderId;
        } catch (e) {
            orderError.value = e instanceof Error ? e.message : String(e);
            resetToken(RECAPTCHA_FORM);
            return null;
        } finally {
            placingOrder.value = false;
        }
    }

    function captureTotals(totals?: QuoteTotals): void {
        if (!totals) {
            return;
        }
        totalSegments.value = Array.isArray(totals.total_segments) ? totals.total_segments : [];
        quoteTotals.value = totals;
        if (typeof totals.grand_total === 'number') {
            grandTotal.value = formatTotal(totals.grand_total);
        }
    }

    function formatTotal(amount: number): string {
        return formatCurrency(currencyFormat.value, amount);
    }

    function addressKey(address: AddressData): string {
        return JSON.stringify([
            address.firstname.trim(),
            address.lastname.trim(),
            address.company.trim(),
            (address.street ?? []).map((line) => line.trim()).filter((line) => line !== ''),
            address.city.trim(),
            address.region.trim(),
            address.regionId ?? null,
            address.postcode.trim(),
            address.countryId.trim(),
            address.telephone.trim(),
            (address.prefix ?? '').trim(),
            (address.middlename ?? '').trim(),
            (address.suffix ?? '').trim(),
            (address.fax ?? '').trim(),
            (address.vatId ?? '').trim(),
            customAttributesKey(address),
        ]);
    }

    function methodInList(method: ShippingMethod | null): boolean {
        return (
            method !== null &&
            shippingMethods.value.some(
                (r) => r.carrier_code === method.carrier_code && r.method_code === method.method_code,
            )
        );
    }

    const canSaveAddress = computed(() => isLoggedIn.value && selectedAddressId.value === null);
    const regionRequired = computed(() => statesRequired.value.includes(shippingAddress.value.countryId));
    const rateReady = computed(() => {
        const a = shippingAddress.value;
        return (
            a.countryId.trim() !== '' &&
            (a.postcode.trim() !== '' || !postcodeRequired(a.countryId, addressRules.value)) &&
            (!regionRequired.value || a.region.trim() !== '' || a.regionId !== null)
        );
    });
    const missingAddressFields = computed(() =>
        missingFields(shippingAddress.value, regionRequired.value, addressRules.value),
    );
    const addressComplete = computed(() => missingAddressFields.value.length === 0);
    const billingIncomplete = computed(
        () =>
            !sameAsShipping.value &&
            missingFields(
                billingAddress.value,
                statesRequired.value.includes(billingAddress.value.countryId),
                addressRules.value,
            ).length > 0,
    );
    const emailReady = computed(() => isLoggedIn.value || email.value.trim() !== '');
    const destinationKey = computed(() =>
        carrierDestination.value
            ? `${carrierDestination.value.carrierCode}:${JSON.stringify(carrierDestination.value.extensionAttributes)}`
            : '',
    );
    const destinationPending = computed(
        () => selectedMethod.value !== null && carrierOwned(selectedMethod.value.carrier_code) && carrierDestination.value === null,
    );
    const shippingSignature = computed(
        () => `${addressKey(shippingAddress.value)}|${selectedMethodKey.value}|${destinationKey.value}`,
    );
    const shippingUnsaved = computed(
        () => !shippingSaved.value || shippingSignature.value !== persistedSignature.value,
    );
    const shippingDirty = computed(() => shippingTouched.value && shippingUnsaved.value);
    const stepIndex = computed(() => STEPS.indexOf(step.value));
    const itemCount = computed(() => items.value.length);
    const selectedMethodKey = computed(() =>
        selectedMethod.value ? `${selectedMethod.value.carrier_code}_${selectedMethod.value.method_code}` : '',
    );
    const requiredAgreementIds = computed(() =>
        agreements.value.filter((a) => a.mode === AGREEMENT_MODE_MANUAL).map((a) => a.agreementId),
    );
    const allRequiredAccepted = computed(() =>
        !agreementsEnabled.value || requiredAgreementIds.value.every((id) => acceptedAgreements.value.includes(id)),
    );
    const offeredMethods = computed(() =>
        paymentMethods.value.filter((method) => !withdrawnMethods.value.includes(method.code)),
    );
    const selectedMethodState = computed(() => stateFor(selectedPayment.value));
    const selectedMethodReady = computed(() => selectedMethodState.value.ready);
    const selectedMethodBlocker = computed(() =>
        selectedMethodReady.value ? '' : selectedMethodState.value.reason,
    );
    const selectedMethodTakesOver = computed(
        () => selectedPayment.value !== '' && selectedMethodState.value.takesOver === true,
    );
    const placeOrderAvailable = computed(
        () => selectedPayment.value !== '' && !selectedMethodState.value.takesOver,
    );
    const totalRows = computed(() =>
        applyTotalRowPolicy(
            buildTotalRows(quoteTotals.value, taxDisplay.value, taxLabels.value),
            totalRowPolicy.value,
        ),
    );
    const visibleItems = computed(() => items.value.slice(0, maxSummaryItems.value));
    const hiddenItemCount = computed(() => Math.max(0, items.value.length - maxSummaryItems.value));

    // A selection the checkout has since withdrawn is a selection it cannot take
    // to a placed order, so it never survives the list it came from.
    watch(offeredMethods, (methods) => {
        if (selectedPayment.value === '' || methods.some((method) => method.code === selectedPayment.value)) {
            return;
        }
        selectedPayment.value = methods[0]?.code ?? '';
    });

    watch(destinationPending, (pending) => {
        if (pending) {
            clearPayment();
        }
    });

    watch(rateReady, (canQuote) => {
        if (!canQuote) {
            clearRates();
        }
    });

    // A total that depends on how the shopper pays — a surcharge, a tax on one
    // tender, a payment-conditioned cart rule — only exists once the cart carries
    // the method. Assigning it on selection is what lets the summary answer
    // "why is this number different" before the order is placed.
    watch(
        () => [step.value, selectedPayment.value, JSON.stringify(stateFor(selectedPayment.value).data)],
        () => {
            void syncSelectedPaymentMethod(selectedPayment.value);
        },
    );

    // The payment methods only exist as the answer to a shipment the quote
    // accepted. The moment the address stops being persistable they describe a
    // quote we can no longer write, so they go — and with them the right to sit
    // on a step that shipping no longer supports. The rates stay: the address is
    // still quotable, it just cannot be saved.
    watch(
        () => addressComplete.value && emailReady.value,
        (canPersist) => {
            if (canPersist) {
                return;
            }
            clearPayment();
            furthestStepIndex.value = Math.min(
                furthestStepIndex.value,
                STEPS.indexOf(CheckoutStep.Shipping),
            );
        },
    );

    return {
        step,
        layout,
        stepIndex,
        furthestStepIndex,
        isLoggedIn,
        email,
        items,
        itemCount,
        subtotal,
        grandTotal,
        currencyFormat,
        shippingAddress,
        savedAddresses,
        selectedAddressId,
        selectedBillingAddressId,
        selectBillingAddress,
        saveAddress,
        canSaveAddress,
        selectAddress,
        regionRequired,
        addressRules,
        rateReady,
        addressComplete,
        missingAddressFields,
        emailReady,
        shippingSignature,
        shippingDirty,
        shippingSyncPending,
        shippingMethods,
        selectedMethod,
        selectedMethodKey,
        paymentMethods,
        offeredMethods,
        withdrawnMethods,
        withdrawMethod,
        paymentRenderers,
        shippingRenderers,
        carrierDestination,
        destinationPending,
        carrierOwned,
        setCarrierDestination,
        withdrawShippingRenderer,
        paymentConfig,
        paymentData,
        extensionConfig,
        methodState,
        rendererFor,
        configFor,
        dataFor,
        stateFor,
        declareMethodState,
        forgetMethodState,
        selectedMethodReady,
        selectedMethodBlocker,
        placeOrderAvailable,
        selectedMethodTakesOver,
        loadingRates,
        ratesRequested,
        savingShipping,
        error,
        billingAddress,
        sameAsShipping,
        selectedPayment,
        totalSegments,
        quoteTotals,
        totalRows,
        taxDisplay,
        taxLabels,
        totalRowPolicy,
        couponCode,
        appliedCoupon,
        couponError,
        placingOrder,
        orderError,
        guestCheckout,
        guestCheckoutLogin,
        displayBillingOnPayment,
        maxSummaryItems,
        agreementsEnabled,
        agreements,
        reCaptcha,
        couponReCaptcha,
        acceptedAgreements,
        requiredAgreementIds,
        allRequiredAccepted,
        visibleItems,
        hiddenItemCount,
        formatTotal,
        ready,
        init,
        initPublic,
        applyPrivate,
        goToStep,
        setEmail,
        checkEmailAvailable,
        toggleAgreement,
        estimateShipping,
        selectMethod,
        saveShipping,
        scheduleShippingSync,
        cancelShippingSync,
        flushShippingSync,
        selectPayment,
        applyCoupon,
        removeCoupon,
        refreshTotals,
        refreshQuote,
        runQuoteMutation,
        waitForQuoteMutations,
        savePaymentInformation,
        placeOrder,
    };
});

export default useCheckout;
