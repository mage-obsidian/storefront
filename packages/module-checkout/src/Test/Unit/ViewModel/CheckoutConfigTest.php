<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\ViewModel;

use Magento\Quote\Model\QuoteIdToMaskedQuoteIdInterface;
use MageObsidian\Checkout\Api\CheckoutExtensionConfigInterface;
use MageObsidian\Checkout\Test\Unit\CheckoutConfigFixture;
use MageObsidian\Checkout\ViewModel\CheckoutConfig;
use MageObsidian\Storefront\Model\Totals\TotalRowPolicy;
use PHPUnit\Framework\TestCase;

/**
 * Server-primed checkout config. We assert the auth mode (logged-in → mine,
 * guest → masked id), the REST base URL and the quote snapshot; needs Magento
 * Quote/Store types, so it runs in a Magento root. The mask-creation path and
 * REST authentication are validated end-to-end in the browser.
 */
class CheckoutConfigTest extends TestCase
{
    use CheckoutConfigFixture;

    protected function setUp(): void
    {
        if (!interface_exists(QuoteIdToMaskedQuoteIdInterface::class)) {
            $this->markTestSkipped('Magento Quote is not available in this runtime.');
        }
    }

    public function testGuestConfigCarriesTheMaskedCartId(): void
    {
        $config = $this->viewModel(isLoggedIn: false, maskedId: 'guestmask123')->getConfig();

        $this->assertFalse($config['isLoggedIn']);
        $this->assertSame('guestmask123', $config['maskedCartId']);
        $this->assertSame('', $config['customerEmail']);
        $this->assertSame('https://shop.test/rest/default/V1/', $config['restBaseUrl']);
        $this->assertSame(2, $config['quote']['itemCount']);
        $this->assertSame('$80.00', $config['quote']['subtotal']);
        $this->assertSame('$88.00', $config['quote']['grandTotal']);
        $this->assertSame('$%s', $config['currencyFormat']);
        $this->assertSame('h1', $config['paymentData']['braintree_cc_vault']['tokens'][0]['publicHash']);
        $this->assertSame('stepped', $config['layoutMode']);
    }

    public function testConfigCarriesTheConfiguredCheckoutLayout(): void
    {
        $config = $this->viewModel(isLoggedIn: false, maskedId: 'guestmask123', layoutMode: 'onepage')->getConfig();

        $this->assertSame('onepage', $config['layoutMode']);
    }

    public function testLoggedInConfigOmitsTheMaskAndCarriesEmail(): void
    {
        $config = $this->viewModel(isLoggedIn: true, maskedId: 'unused')->getConfig();

        $this->assertTrue($config['isLoggedIn']);
        $this->assertSame('', $config['maskedCartId']);
        $this->assertSame('ada@shop.test', $config['customerEmail']);
    }

    public function testConfigCarriesNativeCheckoutOptionsAndAgreements(): void
    {
        $config = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            agreementsEnabled: true,
            agreementItems: [['agreementId' => '7', 'mode' => '1', 'content' => 'Terms', 'checkboxText' => 'I agree', 'contentHeight' => '']]
        )->getConfig();

        $this->assertTrue($config['guestCheckout']);
        $this->assertFalse($config['guestCheckoutLogin']);
        $this->assertTrue($config['displayBillingOnPayment']);
        $this->assertSame(25, $config['maxSummaryItems']);
        $this->assertTrue($config['agreements']['enabled']);
        $this->assertSame(7, $config['agreements']['items'][0]['agreementId']);
    }

    public function testAgreementsArriveWithTheTypesTheCheckoutComparesAgainst(): void
    {
        $config = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            agreementsEnabled: true,
            agreementItems: [
                ['agreementId' => '7', 'mode' => '1', 'content' => 'Terms', 'checkboxText' => 'I agree', 'contentHeight' => null],
                ['agreementId' => '8', 'mode' => '0', 'content' => 'Auto', 'checkboxText' => 'Placing the order accepts', 'contentHeight' => '4rem'],
            ]
        )->getConfig();

        $this->assertSame(
            [
                ['agreementId' => 7, 'mode' => 1, 'content' => 'Terms', 'checkboxText' => 'I agree', 'contentHeight' => ''],
                ['agreementId' => 8, 'mode' => 0, 'content' => 'Auto', 'checkboxText' => 'Placing the order accepts', 'contentHeight' => '4rem'],
            ],
            $config['agreements']['items']
        );
    }

    public function testAgreementsKeepTheFieldsAnotherModuleAdds(): void
    {
        $config = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            agreementsEnabled: true,
            agreementItems: [
                ['agreementId' => '7', 'mode' => '1', 'content' => 'Terms', 'checkboxText' => 'I agree', 'contentHeight' => '', 'region' => 'eu'],
            ]
        )->getConfig();

        $this->assertSame('eu', $config['agreements']['items'][0]['region']);
    }

    /**
     * The whole cacheable-checkout design rests on this: whatever is inlined into
     * the HTML is served from the page cache to every visitor, so a single private
     * key here is a cart leaking across customers.
     */
    /**
     * The site key is the same for every shopper, so the place-order challenge
     * belongs in the half that may reach a cached page. Putting it in the
     * private half would delay the widget until the section request lands, and
     * the shopper would meet the place-order button before the challenge.
     */
    public function testTheChallengeTravelsWithTheCacheableHalf(): void
    {
        $public = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            reCaptchaConfig: ['formKey' => 'place_order', 'sitekey' => 'site-key', 'invisible' => true]
        )->getPublicConfig();

        $this->assertSame('site-key', $public['recaptcha']['sitekey']);
    }

    public function testTheCouponChallengeTravelsWithTheCacheableHalfToo(): void
    {
        $public = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            reCaptchaConfig: ['formKey' => 'coupon_code', 'sitekey' => 'coupon-key', 'invisible' => false]
        )->getPublicConfig();

        $this->assertSame('coupon-key', $public['couponRecaptcha']['sitekey']);
        $this->assertSame([], $public['recaptcha']);
    }

    public function testAStoreWithNoChallengeCarriesNone(): void
    {
        $public = $this->viewModel(isLoggedIn: false, maskedId: 'guestmask123')->getPublicConfig();

        $this->assertSame([], $public['recaptcha']);
        $this->assertSame([], $public['couponRecaptcha']);
    }

    public function testPublicConfigCarriesNoPrivateKeys(): void
    {
        $public = $this->viewModel(isLoggedIn: true, maskedId: 'guestmask123')->getPublicConfig();

        foreach (self::PRIVATE_KEYS as $key) {
            $this->assertArrayNotHasKey($key, $public, sprintf('public config leaks "%s"', $key));
        }
    }

    public function testPrivateDataCarriesTheQuoteAndAuthMode(): void
    {
        $private = $this->viewModel(isLoggedIn: false, maskedId: 'guestmask123')->getPrivateData();

        $keys = array_keys($private);
        $expected = self::PRIVATE_KEYS;
        sort($keys);
        sort($expected);
        $this->assertSame($expected, $keys);
        $this->assertFalse($private['isLoggedIn']);
        $this->assertSame('guestmask123', $private['maskedCartId']);
        $this->assertSame(2, $private['quote']['itemCount']);
        $this->assertSame('$88.00', $private['quote']['grandTotal']);
        $this->assertSame('$%s', $private['currencyFormat']);
        $this->assertSame('h1', $private['paymentData']['braintree_cc_vault']['tokens'][0]['publicHash']);
    }

    /**
     * The split must be total as well as disjoint: a key that falls out of both
     * halves disappears from the island's props without any test failing.
     */
    public function testTheTwoHalvesReconstituteTheWholeConfig(): void
    {
        $viewModel = $this->viewModel(isLoggedIn: false, maskedId: 'guestmask123');

        $whole = array_keys($viewModel->getConfig());
        $halves = array_merge(array_keys($viewModel->getPublicConfig()), self::PRIVATE_KEYS);

        sort($whole);
        sort($halves);
        $this->assertSame($halves, $whole);
        $this->assertCount(27, $whole);
    }

    public function testPrivateDataCarriesTheShippingChoiceHeldOnTheQuote(): void
    {
        $private = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            quoteShipping: self::QUOTE_SHIPPING
        )->getPrivateData();

        $shipping = $private['shipping'];
        $this->assertSame('Grace', $shipping['address']['firstname']);
        $this->assertSame(['440 Ocean Drive', 'Apt 2'], $shipping['address']['street']);
        $this->assertSame('Miami', $shipping['address']['city']);
        $this->assertSame('Florida', $shipping['address']['region']);
        $this->assertSame(18, $shipping['address']['regionId']);
        $this->assertSame('33139', $shipping['address']['postcode']);
        $this->assertSame('US', $shipping['address']['countryId']);
        $this->assertSame(['carrier_code' => 'tablerate', 'method_code' => 'bestway'], $shipping['method']);
        $this->assertSame('grace@shop.test', $shipping['email']);
    }

    public function testTheGuestEmailFallsBackToTheAddressThatCarriedIt(): void
    {
        $private = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            quoteShipping: array_merge(self::QUOTE_SHIPPING, ['email' => '', 'billingEmail' => 'grace@shop.test'])
        )->getPrivateData();

        $this->assertSame('grace@shop.test', $private['shipping']['email']);
    }

    public function testAnUntouchedQuoteCarriesNoShippingChoice(): void
    {
        $private = $this->viewModel(isLoggedIn: false, maskedId: 'guestmask123')->getPrivateData();

        $this->assertNull($private['shipping']['address']);
        $this->assertSame(['carrier_code' => '', 'method_code' => ''], $private['shipping']['method']);
        $this->assertSame('', $private['shipping']['email']);
    }

    public function testTheShippingMethodIsSplitOnTheFirstUnderscoreOnly(): void
    {
        $private = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            quoteShipping: array_merge(self::QUOTE_SHIPPING, ['method' => 'ups_11_XDM'])
        )->getPrivateData();

        $this->assertSame(['carrier_code' => 'ups', 'method_code' => '11_XDM'], $private['shipping']['method']);
    }

    public function testAStreetlessQuoteAddressIsNotOfferedForRestore(): void
    {
        $private = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            quoteShipping: ['countryId' => 'US', 'postcode' => '33139', 'street' => ['', ' ']]
        )->getPrivateData();

        $this->assertNull($private['shipping']['address']);
    }

    public function testAVirtualQuoteHasNoShippingToRestore(): void
    {
        $private = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            quoteShipping: self::QUOTE_SHIPPING + ['isVirtual' => true]
        )->getPrivateData();

        $this->assertNull($private['shipping']['address']);
    }

    public function testTheQuoteShippingNeverReachesTheCachedShell(): void
    {
        $inlined = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            shellCacheable: true,
            quoteShipping: self::QUOTE_SHIPPING
        )->getInlineConfig();

        $this->assertArrayNotHasKey('shipping', $inlined);
    }

    /**
     * The two stamps that let the client tell a section computed for another
     * currency or store from a fresh one. Magento only rotates
     * `private_content_version` on POST, so a currency switch — a GET — leaves a
     * stale section in localStorage that nothing else would catch.
     */
    public function testPublicConfigCarriesTheCurrencyItWasRenderedIn(): void
    {
        $public = $this->viewModel(isLoggedIn: false, maskedId: 'guestmask123')->getPublicConfig();

        $this->assertSame('USD', $public['currencyCode']);
        $this->assertSame('default', $public['storeCode']);
    }

    /**
     * The address book is customer data, so it may only travel through the
     * section — never the shell, which is shared by every visitor on this URL.
     */
    public function testPrivateDataCarriesTheCustomerAddressBook(): void
    {
        $private = $this->viewModel(
            isLoggedIn: true,
            maskedId: '',
            addresses: self::ADDRESS_BOOK,
            defaultShippingId: '20'
        )->getPrivateData();

        $this->assertCount(2, $private['addresses']);

        $austin = $private['addresses'][0];
        $this->assertSame(20, $austin['id']);
        $this->assertTrue($austin['isDefaultShipping']);
        $this->assertSame(['12 Baker Street', 'Flat 3'], $austin['street']);
        $this->assertSame(57, $austin['regionId']);
        $this->assertSame('Texas', $austin['region']);
        $this->assertSame('Ada Lovelace, 12 Baker Street, Austin, Texas 78701', $austin['label']);

        $this->assertFalse($private['addresses'][1]['isDefaultShipping']);
    }

    public function testTheCacheableHalfCarriesTheAddressFieldRules(): void
    {
        $rules = [
            'fields' => ['telephone' => ['visible' => true, 'required' => false, 'options' => []]],
            'streetLines' => 3,
            'optionalZipCountries' => ['IE'],
        ];

        $public = $this->viewModel(isLoggedIn: false, maskedId: 'guestmask123', addressFields: $rules)->getPublicConfig();

        $this->assertSame($rules, $public['addressFields']);
    }

    public function testTheCacheableHalfCarriesTheTaxDisplay(): void
    {
        $public = $this->viewModel(isLoggedIn: false, maskedId: 'guestmask123')->getPublicConfig();

        $this->assertSame(['price' => 'both', 'subtotal' => 'incl'], $public['taxDisplay']);
    }

    public function testTheAddressBookCarriesTheOptionalNameFields(): void
    {
        $private = $this->viewModel(
            isLoggedIn: true,
            maskedId: '',
            addresses: [
                self::ADDRESS_BOOK[0] + [
                    'prefix' => 'Dr.', 'middlename' => 'King', 'suffix' => 'FRS', 'fax' => '0102', 'vatId' => 'GB1',
                ],
            ],
            defaultShippingId: '20'
        )->getPrivateData();

        $address = $private['addresses'][0];
        $this->assertSame('Dr.', $address['prefix']);
        $this->assertSame('King', $address['middlename']);
        $this->assertSame('FRS', $address['suffix']);
        $this->assertSame('0102', $address['fax']);
        $this->assertSame('GB1', $address['vatId']);
    }

    public function testTheQuoteShippingAddressCarriesTheOptionalNameFields(): void
    {
        $private = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            quoteShipping: self::QUOTE_SHIPPING + ['prefix' => 'Rear Admiral', 'fax' => '0199', 'vatId' => 'US7']
        )->getPrivateData();

        $address = $private['shipping']['address'];
        $this->assertSame('Rear Admiral', $address['prefix']);
        $this->assertSame('0199', $address['fax']);
        $this->assertSame('US7', $address['vatId']);
    }

    public function testTheAddressBookCarriesTheCustomAttributesOfEachAddress(): void
    {
        $private = $this->viewModel(
            isLoggedIn: true,
            maskedId: '',
            addresses: [
                self::ADDRESS_BOOK[0] + ['customAttributes' => ['barrio' => 'Centro', 'tipo_documento' => 'RUT']],
                self::ADDRESS_BOOK[1],
            ],
            defaultShippingId: '20'
        )->getPrivateData();

        $this->assertSame(['barrio' => 'Centro', 'tipo_documento' => 'RUT'], $private['addresses'][0]['customAttributes']);
        $this->assertSame([], $private['addresses'][1]['customAttributes']);
    }

    public function testTheQuoteShippingAddressCarriesItsCustomAttributes(): void
    {
        $private = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            quoteShipping: self::QUOTE_SHIPPING + ['customAttributes' => ['barrio' => 'Centro']]
        )->getPrivateData();

        $this->assertSame(['barrio' => 'Centro'], $private['shipping']['address']['customAttributes']);
    }

    public function testACustomAttributeThatIsNotAScalarIsLeftOut(): void
    {
        $private = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            quoteShipping: self::QUOTE_SHIPPING + ['customAttributes' => ['barrio' => 'Centro', 'blob' => ['a']]]
        )->getPrivateData();

        $this->assertSame(['barrio' => 'Centro'], $private['shipping']['address']['customAttributes']);
    }

    public function testPrivateDataCarriesWhatEachExtensionKeepsPrivateBySlot(): void
    {
        $private = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            extensions: ['checkout.slot.review' => $this->extensionConfig(['token' => 'abc'])]
        )->getPrivateData();

        $this->assertSame(['checkout.slot.review' => ['token' => 'abc']], $private['extensions']);
    }

    public function testExtensionConfigNeverReachesTheCacheableShell(): void
    {
        $viewModel = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            shellCacheable: true,
            extensions: ['checkout.slot.review' => $this->extensionConfig(['token' => 'abc'])]
        );

        $this->assertArrayNotHasKey('extensions', $viewModel->getPublicConfig());
        $this->assertStringNotContainsString('abc', (string)json_encode($viewModel->getInlineConfig()));
    }

    public function testAnExtensionThatFailsOrIsNotOneIsLeftOut(): void
    {
        $failing = $this->createStub(CheckoutExtensionConfigInterface::class);
        $failing->method('getConfig')->willThrowException(new \RuntimeException('boom'));

        $private = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            extensions: [
                'broken' => $failing,
                'not.an.extension' => new \stdClass(),
                'ok' => $this->extensionConfig(['a' => 1]),
            ]
        )->getPrivateData();

        $this->assertSame(['ok' => ['a' => 1]], $private['extensions']);
    }

    public function testTheCacheableHalfCarriesTheTotalRowPolicy(): void
    {
        $policy = $this->createStub(TotalRowPolicy::class);
        $policy->method('toArray')->willReturn(['hidden' => ['discount'], 'showTax' => true]);

        $public = $this->viewModel(isLoggedIn: false, maskedId: 'guestmask123', totalRowPolicy: $policy)->getPublicConfig();

        $this->assertSame(['hidden' => ['discount'], 'showTax' => true], $public['totalRowPolicy']);
    }

    public function testWithoutAPolicyTheClientGetsAnEmptyOne(): void
    {
        $public = $this->viewModel(isLoggedIn: false, maskedId: 'guestmask123')->getPublicConfig();

        $this->assertSame([], $public['totalRowPolicy']);
    }

    public function testAGuestHasNoAddressBook(): void
    {
        $private = $this->viewModel(isLoggedIn: false, maskedId: 'guestmask123')->getPrivateData();

        $this->assertSame([], $private['addresses']);
    }

    public function testTheAddressBookNeverReachesTheCachedShell(): void
    {
        $inlined = $this->viewModel(
            isLoggedIn: true,
            maskedId: '',
            shellCacheable: true,
            addresses: self::ADDRESS_BOOK,
            defaultShippingId: '20'
        )->getInlineConfig();

        $this->assertArrayNotHasKey('addresses', $inlined);
    }

    public function testPrivateDataStampsTheContextItWasComputedIn(): void
    {
        $private = $this->viewModel(isLoggedIn: false, maskedId: 'guestmask123')->getPrivateData();

        $this->assertSame(['storeCode' => 'default', 'currencyCode' => 'USD'], $private['context']);
    }

    /**
     * What the page actually writes into its HTML. On the cacheable path this is
     * the only thing standing between the design and a cart in the page cache.
     */
    public function testTheCachedShellInlinesOnlyThePublicHalf(): void
    {
        $inlined = $this->viewModel(isLoggedIn: true, maskedId: 'guestmask123', shellCacheable: true)
            ->getInlineConfig();

        foreach (self::PRIVATE_KEYS as $key) {
            $this->assertArrayNotHasKey($key, $inlined, sprintf('cached shell inlines "%s"', $key));
        }
        $this->assertSame('stepped', $inlined['layoutMode']);
    }

    public function testTheUncachedPageStillInlinesEverything(): void
    {
        $viewModel = $this->viewModel(isLoggedIn: false, maskedId: 'guestmask123', shellCacheable: false);

        $this->assertSame($viewModel->getConfig(), $viewModel->getInlineConfig());
        $this->assertSame('guestmask123', $viewModel->getInlineConfig()['maskedCartId']);
    }

    public function testTheMethodConfigTravelsWithTheCacheableHalf(): void
    {
        $paymentConfig = ['checkmo' => ['payableTo' => 'The Store'], 'ccform' => ['icons' => []]];
        $viewModel = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            shellCacheable: true,
            paymentConfig: $paymentConfig
        );

        $this->assertSame($paymentConfig, $viewModel->getPublicConfig()['payment']);
        $this->assertSame($paymentConfig, $viewModel->getInlineConfig()['payment']);
    }

    public function testTheCacheableHalfIsTheSameForTwoShoppers(): void
    {
        $paymentConfig = ['checkmo' => ['payableTo' => 'The Store']];
        $guest = $this->viewModel(
            isLoggedIn: false,
            maskedId: 'guestmask123',
            shellCacheable: true,
            paymentConfig: $paymentConfig
        )->getPublicConfig();
        $shopper = $this->viewModel(
            isLoggedIn: true,
            maskedId: 'unused',
            shellCacheable: true,
            addresses: self::ADDRESS_BOOK,
            quoteShipping: self::QUOTE_SHIPPING,
            paymentConfig: $paymentConfig
        )->getPublicConfig();

        $this->assertSame($guest, $shopper);
    }

    /** Mirrors the two addresses seeded on the e2e customer in zento-obsidian. */
    private const ADDRESS_BOOK = [
        [
            'id' => 20, 'firstname' => 'Ada', 'lastname' => 'Lovelace',
            'company' => 'Analytical Engines', 'street' => ['12 Baker Street', 'Flat 3'],
            'city' => 'Austin', 'region' => 'Texas', 'regionId' => 57, 'postcode' => '78701',
            'countryId' => 'US', 'telephone' => '+1 512 555 0142',
        ],
        [
            'id' => 21, 'firstname' => 'Ada', 'lastname' => 'Lovelace',
            'company' => '', 'street' => ['440 Ocean Drive'],
            'city' => 'Miami', 'region' => 'Florida', 'regionId' => 18, 'postcode' => '33139',
            'countryId' => 'US', 'telephone' => '+1 305 555 0199',
        ],
    ];

    private const QUOTE_SHIPPING = [
        'firstname' => 'Grace', 'lastname' => 'Hopper', 'company' => '',
        'street' => ['440 Ocean Drive', 'Apt 2', ''], 'city' => 'Miami',
        'region' => 'Florida', 'regionId' => '18', 'postcode' => '33139',
        'countryId' => 'US', 'telephone' => '+1 305 555 0199',
        'method' => 'tablerate_bestway', 'email' => 'grace@shop.test',
    ];

    private const PRIVATE_KEYS = [
        'isLoggedIn',
        'customerEmail',
        'maskedCartId',
        'quote',
        'shipping',
        'paymentData',
        // Depends on the request currency, so it varies; keeping it out of the
        // cached shell removes a vary dimension instead of trusting one.
        'currencyFormat',
        'context',
        'addresses',
        'extensions',
    ];

    private function viewModel(
        bool $isLoggedIn,
        string $maskedId,
        string $layoutMode = 'stepped',
        bool $agreementsEnabled = false,
        array $agreementItems = [],
        bool $shellCacheable = false,
        array $addresses = [],
        ?string $defaultShippingId = null,
        array $quoteShipping = [],
        array $reCaptchaConfig = [],
        array $paymentConfig = [],
        array $addressFields = [],
        array $extensions = [],
        ?TotalRowPolicy $totalRowPolicy = null
    ): CheckoutConfig {
        return $this->checkoutConfig(
            $isLoggedIn,
            $maskedId,
            $layoutMode,
            $agreementsEnabled,
            $agreementItems,
            $shellCacheable,
            $addresses,
            $defaultShippingId,
            $quoteShipping,
            $reCaptchaConfig,
            $paymentConfig,
            $addressFields,
            $extensions,
            $totalRowPolicy
        );
    }

    private function extensionConfig(array $config): CheckoutExtensionConfigInterface
    {
        $extension = $this->createStub(CheckoutExtensionConfigInterface::class);
        $extension->method('getConfig')->willReturn($config);

        return $extension;
    }
}
