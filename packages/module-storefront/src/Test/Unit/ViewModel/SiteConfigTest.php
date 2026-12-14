<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\ViewModel;

use Magento\Framework\Locale\Format;
use Magento\Framework\Locale\FormatInterface;
use Magento\Framework\Locale\ResolverInterface;
use Magento\Framework\Session\Config\ConfigInterface;
use Magento\Framework\UrlInterface;
use Magento\Store\Api\Data\WebsiteInterface;
use Magento\Store\Model\Store;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Storefront\ViewModel\SiteConfig;
use PHPUnit\Framework\TestCase;

class SiteConfigTest extends TestCase
{
    protected function setUp(): void
    {
        if (!interface_exists(ConfigInterface::class) || !interface_exists(StoreManagerInterface::class)) {
            $this->markTestSkipped('The Magento framework is not available in this runtime.');
        }
    }

    private function viewModel(
        string $domain = '',
        string $path = '/',
        int $lifetime = 3600,
        bool $secure = false,
        string $sameSite = 'Lax',
        int $websiteId = 1,
        int $storeId = 1,
        string $storeCode = 'default',
        string $baseUrl = 'https://shop.test/',
        string $locale = 'en_US',
        string $currency = 'USD',
        ?array $priceFormat = null,
        ?FormatInterface $localeFormat = null
    ): SiteConfig {
        $session = $this->createStub(ConfigInterface::class);
        $session->method('getCookieDomain')->willReturn($domain);
        $session->method('getCookiePath')->willReturn($path);
        $session->method('getCookieLifetime')->willReturn($lifetime);
        $session->method('getCookieSecure')->willReturn($secure);
        $session->method('getCookieSameSite')->willReturn($sameSite);

        $website = $this->createStub(WebsiteInterface::class);
        $website->method('getId')->willReturn((string)$websiteId);
        $stores = $this->createStub(StoreManagerInterface::class);
        $stores->method('getWebsite')->willReturn($website);

        $store = $this->createStub(Store::class);
        $store->method('getId')->willReturn((string)$storeId);
        $store->method('getCode')->willReturn($storeCode);
        $store->method('getBaseUrl')->willReturn($baseUrl);
        $store->method('getCurrentCurrencyCode')->willReturn($currency);
        $stores->method('getStore')->willReturn($store);

        $url = $this->createStub(UrlInterface::class);
        $url->method('getBaseUrl')->willReturn($baseUrl);
        $url->method('getUrl')->willReturnCallback(static fn(string $route): string => 'https://shop.test/' . $route);

        if ($localeFormat === null) {
            $localeFormat = $this->createStub(FormatInterface::class);
            $localeFormat->method('getPriceFormat')->willReturn($priceFormat ?? [
                'pattern' => '$%s',
                'precision' => 2,
                'requiredPrecision' => 2,
                'decimalSymbol' => '.',
                'groupSymbol' => ',',
                'groupLength' => 3,
                'integerRequired' => false,
            ]);
        }

        $localeResolver = $this->createStub(ResolverInterface::class);
        $localeResolver->method('getLocale')->willReturn($locale);

        return new SiteConfig($session, $stores, $url, $localeFormat, $localeResolver);
    }

    public function testItEmitsTheExactVersionTwoSchemaWithNoUnexpectedFields(): void
    {
        $config = $this->viewModel(
            domain: 'shop.test',
            path: '/',
            lifetime: 3600,
            secure: true,
            sameSite: 'Lax',
            websiteId: 2,
            storeId: 5,
            storeCode: 'fr',
            baseUrl: 'https://shop.test/fr/',
            locale: 'fr_FR',
            currency: 'EUR',
            priceFormat: [
                'pattern' => '%s €',
                'precision' => 2,
                'requiredPrecision' => 2,
                'decimalSymbol' => ',',
                'groupSymbol' => ' ',
                'groupLength' => 3,
                'integerRequired' => false,
                'extraIgnoredKey' => 'ignored',
            ]
        )->toArray();

        $this->assertSame(
            [
                'version' => 2,
                'cookie' => [
                    'domain' => '.shop.test',
                    'path' => '/',
                    'lifetime' => 3600,
                    'secure' => true,
                    'sameSite' => 'lax',
                ],
                'websiteId' => 2,
                'storeId' => 5,
                'storeCode' => 'fr',
                'baseUrl' => 'https://shop.test/fr/',
                'locale' => 'fr_FR',
                'currency' => [
                    'code' => 'EUR',
                    'precision' => 2,
                    'decimalSymbol' => ',',
                    'groupSymbol' => ' ',
                    'groupLength' => 3,
                    'pattern' => '%s €',
                ],
                'noCookiesUrl' => 'https://shop.test/cookie/index/noCookies',
            ],
            $config
        );
    }

    public function testItCarriesAVersionAndTheWebsiteId(): void
    {
        $config = $this->viewModel(websiteId: 3)->toArray();

        $this->assertSame(2, $config['version']);
        $this->assertSame(3, $config['websiteId']);
    }

    public function testItCarriesTheStoreContextAndMapsPriceFormatForActiveLocaleAndCurrency(): void
    {
        $localeFormat = $this->createMock(FormatInterface::class);
        $localeFormat->expects($this->once())
            ->method('getPriceFormat')
            ->with('es_ES', 'EUR')
            ->willReturn([
                'pattern' => '%s €',
                'precision' => 2,
                'requiredPrecision' => 2,
                'decimalSymbol' => ',',
                'groupSymbol' => '.',
                'groupLength' => 3,
                'integerRequired' => false,
            ]);

        $config = $this->viewModel(
            storeId: 4,
            storeCode: 'es',
            baseUrl: 'https://shop.test/es/',
            locale: 'es_ES',
            currency: 'EUR',
            localeFormat: $localeFormat
        )->toArray();

        $this->assertSame(4, $config['storeId']);
        $this->assertSame('es', $config['storeCode']);
        $this->assertSame('https://shop.test/es/', $config['baseUrl']);
        $this->assertSame('es_ES', $config['locale']);
        $this->assertSame(
            [
                'code' => 'EUR',
                'precision' => 2,
                'decimalSymbol' => ',',
                'groupSymbol' => '.',
                'groupLength' => 3,
                'pattern' => '%s €',
            ],
            $config['currency']
        );
    }

    public function testItPassesLocaleAndCurrencyToConcreteMagentoFormatInstance(): void
    {
        $localeFormat = $this->createMock(Format::class);
        $localeFormat->expects($this->once())
            ->method('getPriceFormat')
            ->with('de_DE', 'EUR')
            ->willReturn([
                'pattern' => '%s €',
                'precision' => 2,
                'decimalSymbol' => ',',
                'groupSymbol' => '.',
                'groupLength' => 3,
            ]);

        $config = $this->viewModel(
            locale: 'de_DE',
            currency: 'EUR',
            localeFormat: $localeFormat
        )->toArray();

        $this->assertSame(
            [
                'code' => 'EUR',
                'precision' => 2,
                'decimalSymbol' => ',',
                'groupSymbol' => '.',
                'groupLength' => 3,
                'pattern' => '%s €',
            ],
            $config['currency']
        );
    }

    public function testItPreservesZeroPrecisionAndEmptyGroupingValuesFromPriceFormat(): void
    {
        $config = $this->viewModel(
            locale: 'ja_JP',
            currency: 'JPY',
            priceFormat: [
                'pattern' => '¥%s',
                'precision' => 0,
                'requiredPrecision' => 0,
                'decimalSymbol' => '',
                'groupSymbol' => '',
                'groupLength' => 0,
                'integerRequired' => true,
            ]
        )->toArray();

        $this->assertSame(
            [
                'code' => 'JPY',
                'precision' => 0,
                'decimalSymbol' => '',
                'groupSymbol' => '',
                'groupLength' => 0,
                'pattern' => '¥%s',
            ],
            $config['currency']
        );
    }

    public function testItNamesThePageThatExplainsWhatToDoWithoutCookies(): void
    {
        $this->assertSame('https://shop.test/cookie/index/noCookies', $this->viewModel()->toArray()['noCookiesUrl']);
    }

    public function testItPublishesEverythingTheCookieWritesNeed(): void
    {
        $config = $this->viewModel('shop.test', '/shop', 7200, true, 'Strict')->toArray();

        $this->assertSame(
            ['domain' => '.shop.test', 'path' => '/shop', 'lifetime' => 7200, 'secure' => true, 'sameSite' => 'strict'],
            $config['cookie']
        );
    }

    public function testAnEmptyDomainStaysEmptySoTheCookieStaysHostOnly(): void
    {
        $this->assertSame('', $this->viewModel('')->toArray()['cookie']['domain']);
    }

    public function testADomainThatAlreadyStartsWithADotIsLeftAlone(): void
    {
        $this->assertSame('.shop.test', $this->viewModel('.shop.test')->toArray()['cookie']['domain']);
    }

    public function testAnIpAddressIsNeverGivenALeadingDot(): void
    {
        $this->assertSame('10.0.0.5', $this->viewModel('10.0.0.5')->toArray()['cookie']['domain']);
    }

    public function testTheJsonCannotCloseTheScriptTagItSitsIn(): void
    {
        $json = $this->viewModel('shop.test</script>')->toJson();

        $this->assertStringNotContainsString('</script>', $json);
        $this->assertSame(2, json_decode($json, true)['version']);
    }
}
