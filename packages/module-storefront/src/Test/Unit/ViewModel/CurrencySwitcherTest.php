<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\ViewModel;

use Magento\Directory\Model\Currency;
use Magento\Framework\UrlInterface;
use Magento\Store\Model\Store;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Storefront\ViewModel\CurrencySwitcher;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;
use RuntimeException;

/**
 * Currency switcher data source. Lists the store's allowed currencies, flags the
 * active one, and builds the native `directory/currency/switch` GET URL (with a
 * uenc return param). The switch controller is a GET action, so no POST/form-key
 * is needed. Needs Magento Store types, so it runs in a Magento root.
 */
class CurrencySwitcherTest extends TestCase
{
    private StoreManagerInterface&MockObject $storeManager;
    private UrlInterface&MockObject $url;

    protected function setUp(): void
    {
        if (!interface_exists(StoreManagerInterface::class)) {
            $this->markTestSkipped('Magento Store is not available in this runtime.');
        }
        $this->storeManager = $this->createMock(StoreManagerInterface::class);
        $this->url = $this->createMock(UrlInterface::class);
    }

    /**
     * @param array<int, string> $available
     * @param array<string, float>|null $rates
     */
    private function withCurrencies(array $available, string $current, ?array $rates = null, string $base = 'USD'): void
    {
        $rates ??= array_fill_keys($available, 1.25);
        $baseCurrency = $this->createMock(Currency::class);
        $baseCurrency->method('getRate')->willReturnCallback(
            static fn (string $code): float => (float)($rates[$code] ?? 0.0)
        );
        $store = $this->createMock(Store::class);
        $store->method('getCurrentCurrencyCode')->willReturn($current);
        $store->method('getAvailableCurrencyCodes')->willReturn($available);
        $store->method('getBaseCurrencyCode')->willReturn($base);
        $store->method('getBaseCurrency')->willReturn($baseCurrency);
        $this->storeManager->method('getStore')->willReturn($store);

        $this->url->method('getUrl')->willReturnCallback(
            static fn(string $route, array $params): string
                => 'https://shop.test/' . $route . '?currency=' . ($params['_query']['currency'] ?? '')
        );
    }

    private function subject(): CurrencySwitcher
    {
        return new CurrencySwitcher($this->storeManager, $this->url);
    }

    public function testMapsAllowedCurrenciesAndFlagsCurrent(): void
    {
        $this->withCurrencies(['USD', 'EUR'], 'USD');

        $items = $this->subject()->getItems();

        $this->assertCount(2, $items);
        $this->assertSame('USD', $items[0]['label']);
        $this->assertTrue($items[0]['current']);
        $this->assertSame('EUR', $items[1]['label']);
        $this->assertFalse($items[1]['current']);
        $this->assertStringContainsString('currency=EUR', $items[1]['url']);
    }

    public function testCurrentLabelAndHasMultiple(): void
    {
        $this->withCurrencies(['USD', 'EUR'], 'EUR');

        $subject = $this->subject();

        $this->assertSame('EUR', $subject->getCurrentLabel());
        $this->assertTrue($subject->hasMultiple());
    }

    public function testHasMultipleIsFalseForSingleCurrency(): void
    {
        $this->withCurrencies(['USD'], 'USD');

        $this->assertFalse($this->subject()->hasMultiple());
    }

    public function testDoesNotBakeServerUencIntoEsiCacheableSwitchLinks(): void
    {
        $store = $this->createMock(Store::class);
        $store->method('getCurrentCurrencyCode')->willReturn('USD');
        $store->method('getAvailableCurrencyCodes')->willReturn(['USD', 'EUR']);
        $store->method('getBaseCurrencyCode')->willReturn('USD');
        $baseCurrency = $this->createMock(Currency::class);
        $baseCurrency->method('getRate')->willReturn(0.9);
        $store->method('getBaseCurrency')->willReturn($baseCurrency);
        $this->storeManager->method('getStore')->willReturn($store);

        $this->url->expects($this->never())->method('getCurrentUrl');

        $capturedQueries = [];
        $this->url->method('getUrl')->willReturnCallback(
            static function (string $route, array $params) use (&$capturedQueries): string {
                $query = $params['_query'] ?? [];
                $capturedQueries[] = $query;

                return 'https://shop.test/' . $route . '?' . http_build_query($query);
            }
        );

        $items = $this->subject()->getItems();

        $this->assertSame([['currency' => 'USD'], ['currency' => 'EUR']], $capturedQueries);
        $this->assertStringNotContainsString('uenc', $items[1]['url']);
    }

    public function testLeavesOutACurrencyWithoutAnExchangeRate(): void
    {
        $this->withCurrencies(['USD', 'EUR', 'CLP'], 'USD', ['EUR' => 0.9, 'CLP' => 0.0]);

        $labels = array_column($this->subject()->getItems(), 'label');

        $this->assertSame(['USD', 'EUR'], $labels);
    }

    public function testLeavesOutACurrencyWhoseRateIsNotNumeric(): void
    {
        $baseCurrency = $this->createMock(Currency::class);
        $baseCurrency->method('getRate')->willReturnCallback(
            static fn (string $code): mixed => $code === 'EUR' ? false : 'n/a'
        );
        $store = $this->createMock(Store::class);
        $store->method('getCurrentCurrencyCode')->willReturn('USD');
        $store->method('getAvailableCurrencyCodes')->willReturn(['USD', 'EUR', 'GBP']);
        $store->method('getBaseCurrencyCode')->willReturn('USD');
        $store->method('getBaseCurrency')->willReturn($baseCurrency);
        $this->storeManager->method('getStore')->willReturn($store);
        $this->url->method('getUrl')->willReturn('https://shop.test/switch');

        $this->assertSame(['USD'], array_column($this->subject()->getItems(), 'label'));
    }

    public function testTheBaseCurrencyNeedsNoRateOfItsOwn(): void
    {
        $this->withCurrencies(['EUR', 'USD'], 'EUR', ['USD' => 0.0], 'EUR');

        $this->assertSame(['EUR'], array_column($this->subject()->getItems(), 'label'));
    }

    public function testHasMultipleIsFalseWhenOnlyTheBaseCurrencyHasARate(): void
    {
        $this->withCurrencies(['USD', 'EUR'], 'USD', ['EUR' => 0.0]);

        $this->assertFalse($this->subject()->hasMultiple());
    }

    public function testTheRateLookupFailingDropsTheCurrencyInsteadOfTheWholeSwitcher(): void
    {
        $baseCurrency = $this->createMock(Currency::class);
        $baseCurrency->method('getRate')->willThrowException(new RuntimeException('no rates table'));
        $store = $this->createMock(Store::class);
        $store->method('getCurrentCurrencyCode')->willReturn('USD');
        $store->method('getAvailableCurrencyCodes')->willReturn(['USD', 'EUR']);
        $store->method('getBaseCurrencyCode')->willReturn('USD');
        $store->method('getBaseCurrency')->willReturn($baseCurrency);
        $this->storeManager->method('getStore')->willReturn($store);
        $this->url->method('getUrl')->willReturn('https://shop.test/switch');

        $this->assertSame(['USD'], array_column($this->subject()->getItems(), 'label'));
    }
}
