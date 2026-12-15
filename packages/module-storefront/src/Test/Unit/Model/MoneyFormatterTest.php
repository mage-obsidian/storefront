<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model;

use Magento\Framework\Locale\FormatInterface;
use Magento\Framework\Locale\ResolverInterface;
use Magento\Framework\Pricing\PriceCurrencyInterface;
use Magento\Store\Model\Store;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Storefront\Model\MoneyFormatter;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;
use RuntimeException;

class MoneyFormatterTest extends TestCase
{
    private PriceCurrencyInterface&MockObject $priceCurrency;
    private FormatInterface&MockObject $localeFormat;
    private ResolverInterface&MockObject $resolver;
    private StoreManagerInterface&MockObject $storeManager;

    protected function setUp(): void
    {
        $this->priceCurrency = $this->createMock(PriceCurrencyInterface::class);
        $this->localeFormat = $this->createMock(FormatInterface::class);
        $this->resolver = $this->createMock(ResolverInterface::class);
        $this->resolver->method('getLocale')->willReturn('ja_JP');
        $this->storeManager = $this->createMock(StoreManagerInterface::class);
    }

    private function subject(): MoneyFormatter
    {
        return new MoneyFormatter($this->priceCurrency, $this->localeFormat, $this->resolver, $this->storeManager);
    }

    private function storeCurrency(string $code): void
    {
        $store = $this->createMock(Store::class);
        $store->method('getCurrentCurrencyCode')->willReturn($code);
        $this->storeManager->method('getStore')->willReturn($store);
    }

    public function testUsesThePrecisionOfTheCurrencyInsteadOfTheDefault(): void
    {
        $this->localeFormat->method('getPriceFormat')->willReturn(['precision' => 0]);
        $this->priceCurrency->expects($this->once())->method('format')
            ->with(1234.6, false, 0, null, 'JPY')
            ->willReturn('￥1,235');

        $this->assertSame('￥1,235', $this->subject()->format(1234.6, false, 'JPY'));
    }

    public function testFallsBackToTheStoreCurrentCurrencyWhenNoneIsGiven(): void
    {
        $this->storeCurrency('CLP');
        $this->localeFormat->expects($this->once())->method('getPriceFormat')
            ->with('ja_JP', 'CLP')
            ->willReturn(['precision' => 0]);
        $this->priceCurrency->expects($this->once())->method('format')
            ->with(10, true, 0, null, null)
            ->willReturn('<span class="price">$10</span>');

        $this->assertSame('<span class="price">$10</span>', $this->subject()->format(10));
    }

    public function testKeepsTheContainerFlag(): void
    {
        $this->localeFormat->method('getPriceFormat')->willReturn(['precision' => 2]);
        $this->priceCurrency->expects($this->once())->method('format')
            ->with(5, true, 2, null, 'USD')
            ->willReturn('x');

        $this->subject()->format(5, true, 'USD');
    }

    public function testReadsEachLocaleAndCurrencyPairOnce(): void
    {
        $this->localeFormat->expects($this->once())->method('getPriceFormat')->willReturn(['precision' => 3]);

        $subject = $this->subject();

        $this->assertSame(3, $subject->precision('KWD'));
        $this->assertSame(3, $subject->precision('KWD'));
    }

    public function testFallsBackToTheDefaultPrecisionWhenTheFormatIsUnusable(): void
    {
        $this->localeFormat->method('getPriceFormat')->willReturn(['pattern' => '%s']);

        $this->assertSame(PriceCurrencyInterface::DEFAULT_PRECISION, $this->subject()->precision('USD'));
    }

    public function testFallsBackToTheDefaultPrecisionWhenTheLookupFails(): void
    {
        $this->localeFormat->method('getPriceFormat')->willThrowException(new RuntimeException('no locale'));

        $this->assertSame(PriceCurrencyInterface::DEFAULT_PRECISION, $this->subject()->precision('USD'));
    }

    public function testNeverReturnsANegativePrecision(): void
    {
        $this->localeFormat->method('getPriceFormat')->willReturn(['precision' => -1]);

        $this->assertSame(0, $this->subject()->precision('USD'));
    }
}
