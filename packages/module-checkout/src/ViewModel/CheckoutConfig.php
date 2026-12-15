<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\ViewModel;

use Magento\Checkout\Model\Session as CheckoutSession;
use Magento\Customer\Api\Data\AddressInterface;
use Magento\CheckoutAgreements\Model\AgreementsConfigProvider;
use Magento\Customer\Model\Session as CustomerSession;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\Pricing\PriceCurrencyInterface;
use Magento\Store\Model\ScopeInterface;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use MageObsidian\Checkout\Api\CheckoutExtensionConfigInterface;
use MageObsidian\Checkout\Model\Payment\MethodConfig;
use MageObsidian\Checkout\Model\Payment\MethodData;
use MageObsidian\Checkout\Model\Shell\Gate;
use MageObsidian\Customer\ViewModel\FormAttributes;
use MageObsidian\ModernFrontend\Model\Config\ConfigProvider;
use MageObsidian\ModernFrontend\Model\Config\Source\CheckoutLayout;
use Magento\Quote\Model\Quote;
use Magento\Quote\Model\QuoteIdMaskFactory;
use Magento\Quote\Model\QuoteIdToMaskedQuoteIdInterface;
use Magento\Quote\Model\ResourceModel\Quote\QuoteIdMask as QuoteIdMaskResource;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Storefront\Model\MoneyFormatter;
use MageObsidian\Storefront\Model\Totals\TotalRowPolicy;
use MageObsidian\Storefront\ViewModel\ReCaptcha;
use Throwable;

/**
 * Server-primed config for the checkout island.
 *
 * The Vue checkout replaces Magento's Knockout one-page, talking to the native
 * REST endpoints. This ViewModel hands the island everything it needs to render
 * the first step and authenticate REST calls WITHOUT a round-trip: the auth mode
 * (logged-in → `carts/mine` via session; guest → `guest-carts/:maskedId`), the
 * REST base, and a snapshot of the quote (items + totals) so the order summary
 * paints immediately. Any failure degrades to a safe, empty-ish config so the
 * page still renders.
 */
class CheckoutConfig implements ArgumentInterface
{
    /**
     * Memoised public payload (store-scoped; safe to inline into a cached page).
     *
     * @var array<string, mixed>|null
     */
    private ?array $publicConfig = null;

    /**
     * Memoised private payload (customer/quote-scoped).
     *
     * @var array<string, mixed>|null
     */
    private ?array $privateData = null;

    /**
     * The key Magento configures the place-order challenge under.
     */
    private const string RECAPTCHA_FORM = 'place_order';
    private const string COUPON_RECAPTCHA_FORM = 'coupon_code';

    /**
     * @param CheckoutSession $checkoutSession
     * @param CustomerSession $customerSession
     * @param StoreManagerInterface $storeManager
     * @param PriceCurrencyInterface $priceCurrency
     * @param MoneyFormatter $moneyFormatter
     * @param QuoteIdToMaskedQuoteIdInterface $quoteIdToMaskedQuoteId
     * @param QuoteIdMaskFactory $quoteIdMaskFactory
     * @param QuoteIdMaskResource $quoteIdMaskResource
     * @param CartItems $cartItems
     * @param MethodData $methodData
     * @param ConfigProvider $configProvider
     * @param ScopeConfigInterface $scopeConfig
     * @param AgreementsConfigProvider $agreementsConfigProvider
     * @param MethodConfig $methodConfig
     * @param Gate $gate
     * @param ReCaptcha $reCaptcha
     * @param FormAttributes $formAttributes
     * @param TaxDisplay $taxDisplay
     * @param CheckoutExtensionConfigInterface[] $extensions
     * @param TotalRowPolicy|null $totalRowPolicy
     */
    public function __construct(
        private readonly CheckoutSession $checkoutSession,
        private readonly CustomerSession $customerSession,
        private readonly StoreManagerInterface $storeManager,
        private readonly PriceCurrencyInterface $priceCurrency,
        private readonly MoneyFormatter $moneyFormatter,
        private readonly QuoteIdToMaskedQuoteIdInterface $quoteIdToMaskedQuoteId,
        private readonly QuoteIdMaskFactory $quoteIdMaskFactory,
        private readonly QuoteIdMaskResource $quoteIdMaskResource,
        private readonly CartItems $cartItems,
        private readonly MethodData $methodData,
        private readonly ConfigProvider $configProvider,
        private readonly ScopeConfigInterface $scopeConfig,
        private readonly AgreementsConfigProvider $agreementsConfigProvider,
        private readonly MethodConfig $methodConfig,
        private readonly Gate $gate,
        private readonly ReCaptcha $reCaptcha,
        private readonly FormAttributes $formAttributes,
        private readonly TaxDisplay $taxDisplay,
        private readonly array $extensions = [],
        private readonly ?TotalRowPolicy $totalRowPolicy = null
    ) {
    }

    /**
     * The full config payload the island mounts with (memoised).
     *
     * @return array<string, mixed>
     */
    public function getConfig(): array
    {
        return $this->getPublicConfig() + $this->getPrivateData();
    }

    /**
     * What the page writes into its HTML: the public half alone when cacheable,
     * since that is all that stands between this and a cart in the page cache.
     *
     * @return array<string, mixed>
     */
    public function getInlineConfig(): array
    {
        return $this->gate->isCacheable() ? $this->getPublicConfig() : $this->getConfig();
    }

    /**
     * The store-scoped half. Touches neither the quote nor the customer session:
     * a cached shell must not pay for, or start, one.
     *
     * @return array<string, mixed>
     */
    public function getPublicConfig(): array
    {
        if ($this->publicConfig === null) {
            try {
                $this->publicConfig = $this->buildPublic();
            } catch (Throwable) {
                $this->publicConfig = $this->emptyPublicConfig();
            }
        }

        return $this->publicConfig;
    }

    /**
     * The customer/quote-scoped half. `currencyFormat` belongs here because it
     * follows the request currency: keeping it out removes a vary dimension
     * rather than trusting one.
     *
     * @return array<string, mixed>
     */
    public function getPrivateData(): array
    {
        if ($this->privateData === null) {
            try {
                $this->privateData = $this->buildPrivate();
            } catch (Throwable) {
                $this->privateData = $this->emptyPrivateData();
            }
        }

        return $this->privateData;
    }

    /**
     * The config as a JSON string for the island props.
     *
     * @return string
     */
    public function getConfigJson(): string
    {
        return (string)json_encode($this->getConfig());
    }

    /**
     * Assemble the store-scoped half.
     *
     * @return array<string, mixed>
     */
    private function buildPublic(): array
    {
        $store = $this->storeManager->getStore();
        $baseUrl = (string)$store->getBaseUrl();
        $storeCode = (string)$store->getCode();

        return [
            'storeCode' => $storeCode,
            'currencyCode' => $this->currencyCode(),
            'baseUrl' => $baseUrl,
            'restBaseUrl' => $baseUrl . 'rest/' . $storeCode . '/V1/',
            'successUrl' => $baseUrl . 'mage-obsidian-checkout/onepage/handover/',
            'layoutMode' => $this->configProvider->getCheckoutLayoutMode(),
            'guestCheckout' => $this->scopeConfig->isSetFlag('checkout/options/guest_checkout', ScopeInterface::SCOPE_STORE),
            'guestCheckoutLogin' => $this->scopeConfig->isSetFlag('checkout/options/enable_guest_checkout_login', ScopeInterface::SCOPE_STORE),
            'displayBillingOnPayment' => (int)$this->scopeConfig->getValue('checkout/options/display_billing_address_on', ScopeInterface::SCOPE_STORE) === 0,
            'maxSummaryItems' => (int)$this->scopeConfig->getValue('checkout/options/max_items_display_count', ScopeInterface::SCOPE_STORE) ?: 10,
            'agreements' => $this->agreements(),
            'payment' => $this->methodConfig->getConfig(),
            // Store-scoped: the site key is the same for every shopper, so it
            // belongs in the half that may reach a cacheable page.
            'recaptcha' => $this->reCaptcha->configFor(self::RECAPTCHA_FORM),
            'couponRecaptcha' => $this->reCaptcha->configFor(self::COUPON_RECAPTCHA_FORM),
            'addressFields' => $this->formAttributes->checkoutConfig(),
            'taxDisplay' => $this->taxDisplay->getConfig(),
            'totalRowPolicy' => $this->totalRowPolicy?->toArray() ?? [],
        ];
    }

    /**
     * Assemble the customer/quote-scoped half.
     *
     * @return array<string, mixed>
     */
    private function buildPrivate(): array
    {
        $quote = $this->checkoutSession->getQuote();
        $isLoggedIn = $this->customerSession->isLoggedIn();

        return [
            'isLoggedIn' => $isLoggedIn,
            'maskedCartId' => $isLoggedIn ? '' : $this->maskedCartId($quote),
            'customerEmail' => $isLoggedIn ? $this->customerEmail() : '',
            'currencyFormat' => $this->currencyFormat(),
            'quote' => $this->quoteSummary($quote),
            'shipping' => $this->quoteShipping($quote),
            'paymentData' => $this->methodData->getData(),
            'addresses' => $isLoggedIn ? $this->addressBook() : [],
            'extensions' => $this->extensionConfig(),
            'context' => $this->context(),
        ];
    }

    /**
     * What each checkout extension keeps private to the shopper, by slot. It only
     * travels with the private half, never in the cacheable shell.
     *
     * @return array<string, array<string, mixed>>
     */
    private function extensionConfig(): array
    {
        $config = [];
        foreach ($this->extensions as $slot => $extension) {
            if (!$extension instanceof CheckoutExtensionConfigInterface) {
                continue;
            }
            try {
                $config[(string)$slot] = $extension->getConfig();
            } catch (Throwable) {
                continue;
            }
        }

        return $config;
    }

    /**
     * @param Quote $quote
     * @return array{address: array<string, mixed>|null, method: array{carrier_code: string, method_code: string}, email: string}
     */
    private function quoteShipping(Quote $quote): array
    {
        $empty = ['address' => null, 'method' => ['carrier_code' => '', 'method_code' => ''], 'email' => ''];

        try {
            if ((bool)$quote->getIsVirtual()) {
                return $empty;
            }
            $address = $quote->getShippingAddress();
            $street = array_values(array_filter(
                (array)$address->getStreet(),
                static fn ($line): bool => trim((string)$line) !== ''
            ));
            if ((string)$address->getCountryId() === '' || $street === []) {
                return $empty;
            }

            return [
                'address' => [
                    'firstname' => (string)$address->getFirstname(),
                    'lastname' => (string)$address->getLastname(),
                    'company' => (string)$address->getCompany(),
                    'street' => $street,
                    'city' => (string)$address->getCity(),
                    'region' => (string)$address->getRegion(),
                    'regionId' => $address->getRegionId() ? (int)$address->getRegionId() : null,
                    'postcode' => (string)$address->getPostcode(),
                    'countryId' => (string)$address->getCountryId(),
                    'telephone' => (string)$address->getTelephone(),
                    'prefix' => (string)$address->getPrefix(),
                    'middlename' => (string)$address->getMiddlename(),
                    'suffix' => (string)$address->getSuffix(),
                    'fax' => (string)$address->getFax(),
                    'vatId' => (string)$address->getVatId(),
                    'customAttributes' => $this->customAttributes($address),
                ],
                'method' => $this->shippingMethod((string)$address->getShippingMethod()),
                'email' => $this->quoteEmail($quote, $address),
            ];
        } catch (Throwable) {
            return $empty;
        }
    }

    /**
     * @param Quote $quote
     * @param mixed $shippingAddress
     * @return string
     */
    private function quoteEmail(Quote $quote, mixed $shippingAddress): string
    {
        $candidates = [
            (string)$quote->getCustomerEmail(),
            (string)$quote->getBillingAddress()?->getEmail(),
            (string)$shippingAddress->getEmail(),
        ];

        foreach ($candidates as $email) {
            if ($email !== '') {
                return $email;
            }
        }

        return '';
    }

    /**
     * @param string $method
     * @return array{carrier_code: string, method_code: string}
     */
    private function shippingMethod(string $method): array
    {
        if ($method === '') {
            return ['carrier_code' => '', 'method_code' => ''];
        }
        [$carrier, $code] = array_pad(explode('_', $method, 2), 2, '');

        return ['carrier_code' => $carrier, 'method_code' => $code];
    }

    /**
     * The customer's saved addresses, shaped like the client's AddressData.
     *
     * @return array<int, array<string, mixed>>
     */
    private function addressBook(): array
    {
        try {
            $customer = $this->customerSession->getCustomerData();
            if ($customer === null) {
                return [];
            }
            $defaultShipping = (string)$customer->getDefaultShipping();

            return array_values(array_map(
                fn (AddressInterface $address): array => $this->addressRow($address, $defaultShipping),
                $customer->getAddresses() ?? []
            ));
        } catch (Throwable) {
            return [];
        }
    }

    /**
     * @param AddressInterface $address
     * @param string $defaultShippingId
     * @return array<string, mixed>
     */
    private function addressRow(AddressInterface $address, string $defaultShippingId): array
    {
        $region = $address->getRegion();
        $regionName = $region ? (string)$region->getRegion() : '';
        $regionId = $region && $region->getRegionId() ? (int)$region->getRegionId() : null;
        $street = array_values(array_filter((array)$address->getStreet(), static fn ($line) => (string)$line !== ''));

        return [
            'id' => (int)$address->getId(),
            'label' => $this->addressLabel($address, $street, $regionName),
            'isDefaultShipping' => (string)$address->getId() === $defaultShippingId,
            'firstname' => (string)$address->getFirstname(),
            'lastname' => (string)$address->getLastname(),
            'company' => (string)$address->getCompany(),
            'street' => $street,
            'city' => (string)$address->getCity(),
            'region' => $regionName,
            'regionId' => $regionId,
            'postcode' => (string)$address->getPostcode(),
            'countryId' => (string)$address->getCountryId(),
            'telephone' => (string)$address->getTelephone(),
            'prefix' => (string)$address->getPrefix(),
            'middlename' => (string)$address->getMiddlename(),
            'suffix' => (string)$address->getSuffix(),
            'fax' => (string)$address->getFax(),
            'vatId' => (string)$address->getVatId(),
            'customAttributes' => $this->customAttributes($address),
        ];
    }

    /**
     * The address's custom attributes as a code => value map, so a field the store
     * added to the address survives the trip through the island.
     *
     * @param mixed $address
     * @return array<string, string>
     */
    private function customAttributes(mixed $address): array
    {
        $attributes = [];
        foreach ((array)$address->getCustomAttributes() as $attribute) {
            $code = (string)$attribute->getAttributeCode();
            $value = $attribute->getValue();
            if ($code !== '' && (is_scalar($value) || $value === null)) {
                $attributes[$code] = (string)$value;
            }
        }

        return $attributes;
    }

    /**
     * One-line summary for the picker. Built here because the region name only
     * exists server-side.
     *
     * @param AddressInterface $address
     * @param array<int, string> $street
     * @param string $regionName
     * @return string
     */
    private function addressLabel(AddressInterface $address, array $street, string $regionName): string
    {
        $parts = [
            trim($address->getFirstname() . ' ' . $address->getLastname()),
            $street[0] ?? '',
            (string)$address->getCity(),
            trim($regionName . ' ' . (string)$address->getPostcode()),
        ];

        return implode(', ', array_filter($parts, static fn (string $part): bool => $part !== ''));
    }

    /**
     * Store and currency this payload was computed for. The version cookie only
     * moves on POST, and a currency or store switch is a GET.
     *
     * @return array{storeCode: string, currencyCode: string}
     */
    private function context(): array
    {
        try {
            $storeCode = (string)$this->storeManager->getStore()->getCode();
        } catch (Throwable) {
            $storeCode = '';
        }

        return ['storeCode' => $storeCode, 'currencyCode' => $this->currencyCode()];
    }

    /**
     * Currency the request is being served in, read from the HTTP context.
     *
     * @return string
     */
    private function currencyCode(): string
    {
        try {
            return (string)$this->storeManager->getStore()->getCurrentCurrencyCode();
        } catch (Throwable) {
            return '';
        }
    }

    /**
     * @return array{enabled: bool, items: array<int, array<string, mixed>>}
     */
    private function agreements(): array
    {
        try {
            $data = $this->agreementsConfigProvider->getConfig()['checkoutAgreements'] ?? [];
            return [
                'enabled' => (bool)($data['isEnabled'] ?? false),
                'items' => array_map(
                    static fn (array $agreement): array => [
                        'agreementId' => (int)($agreement['agreementId'] ?? 0),
                        'mode' => (int)($agreement['mode'] ?? 0),
                        'content' => (string)($agreement['content'] ?? ''),
                        'checkboxText' => (string)($agreement['checkboxText'] ?? ''),
                        'contentHeight' => (string)($agreement['contentHeight'] ?? ''),
                    ] + $agreement,
                    array_values($data['agreements'] ?? [])
                ),
            ];
        } catch (Throwable) {
            return ['enabled' => false, 'items' => []];
        }
    }

    /**
     * Existing masked cart id for the guest quote, creating one if absent (REST
     * `guest-carts` endpoints are authorised by possession of this id).
     *
     * @param Quote $quote
     * @return string
     */
    private function maskedCartId(Quote $quote): string
    {
        $quoteId = (int)$quote->getId();
        if ($quoteId === 0) {
            return '';
        }

        try {
            $masked = $this->quoteIdToMaskedQuoteId->execute($quoteId);
        } catch (Throwable) {
            $masked = '';
        }
        if ($masked !== '') {
            return $masked;
        }

        // No mask yet (frontend session quote): create one. The resource model
        // generates the random masked id on save.
        $quoteIdMask = $this->quoteIdMaskFactory->create();
        $quoteIdMask->setQuoteId($quoteId);
        $this->quoteIdMaskResource->save($quoteIdMask);

        return (string)$quoteIdMask->getMaskedId();
    }

    /**
     * Currency output format (e.g. "$%s") for client-side price rendering.
     *
     * Lets the island format the shipping rates the same way the store does.
     *
     * @return string
     */
    private function currencyFormat(): string
    {
        try {
            return (string)$this->priceCurrency->getCurrency()->getOutputFormat();
        } catch (Throwable) {
            return '%s';
        }
    }

    /**
     * Logged-in customer's email, or '' on failure.
     *
     * @return string
     */
    private function customerEmail(): string
    {
        try {
            return (string)$this->customerSession->getCustomer()->getEmail();
        } catch (Throwable) {
            return '';
        }
    }

    /**
     * Quote snapshot for the order summary (reuses the bag-page row builder).
     *
     * @param Quote $quote
     * @return array<string, mixed>
     */
    private function quoteSummary(Quote $quote): array
    {
        $items = $this->cartItems->getItems();

        return [
            'items' => $items,
            'itemCount' => count($items),
            'subtotal' => $this->moneyFormatter->format((float)$quote->getSubtotal(), false),
            'grandTotal' => $this->moneyFormatter->format((float)$quote->getGrandTotal(), false),
        ];
    }

    /**
     * Safe fallback for the public half (renders an empty checkout rather than
     * failing).
     *
     * @return array<string, mixed>
     */
    private function emptyPublicConfig(): array
    {
        return [
            'storeCode' => '',
            'currencyCode' => '',
            'baseUrl' => '',
            'restBaseUrl' => '',
            'successUrl' => '',
            'layoutMode' => CheckoutLayout::STEPPED,
            'guestCheckout' => true,
            'guestCheckoutLogin' => false,
            'displayBillingOnPayment' => true,
            'maxSummaryItems' => 10,
            'agreements' => ['enabled' => false, 'items' => []],
            'payment' => [],
            'recaptcha' => [],
            'couponRecaptcha' => [],
            'totalRowPolicy' => [],
        ];
    }

    /**
     * Safe fallback for the private half.
     *
     * @return array<string, mixed>
     */
    private function emptyPrivateData(): array
    {
        return [
            'isLoggedIn' => false,
            'maskedCartId' => '',
            'customerEmail' => '',
            'currencyFormat' => '%s',
            'quote' => ['items' => [], 'itemCount' => 0, 'subtotal' => '', 'grandTotal' => ''],
            'shipping' => ['address' => null, 'method' => ['carrier_code' => '', 'method_code' => ''], 'email' => ''],
            'paymentData' => [],
            'addresses' => [],
            'extensions' => [],
            'context' => ['storeCode' => '', 'currencyCode' => ''],
        ];
    }
}
