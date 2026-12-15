<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\ViewModel;

use Magento\Framework\UrlInterface;
use Magento\Store\Model\Store;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Storefront\ViewModel\CurrencySwitcher;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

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
     */
    private function withCurrencies(array $available, string $current): void
    {
        $store = $this->createMock(Store::class);
        $store->method('getCurrentCurrencyCode')->willReturn($current);
        $store->method('getAvailableCurrencyCodes')->willReturn($available);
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
}
