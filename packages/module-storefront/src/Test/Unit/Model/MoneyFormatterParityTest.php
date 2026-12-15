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
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Storefront\Model\MoneyFormatter;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class MoneyFormatterParityTest extends TestCase
{
    /**
     * @return iterable<string, array{string, string, array<string, mixed>, int|float, string}>
     */
    public static function fixtureCases(): iterable
    {
        $fixture = json_decode(
            (string)file_get_contents(dirname(__DIR__, 2) . '/Fixtures/money-parity.json'),
            true,
            512,
            JSON_THROW_ON_ERROR
        );

        foreach ($fixture['cases'] as $case) {
            foreach ($case['amounts'] as $row) {
                yield sprintf('%s %s %s', $case['currency'], $case['locale'], json_encode($row['amount'])) => [
                    $case['currency'],
                    $case['locale'],
                    $case['format'],
                    $row['amount'],
                    $row['expected'],
                ];
            }
        }
    }

    /**
     * @param array<string, mixed> $format
     */
    #[DataProvider('fixtureCases')]
    public function testFormatsEveryFixtureAmountByteForByte(
        string $currency,
        string $locale,
        array $format,
        int|float $amount,
        string $expected
    ): void {
        $formatter = $this->formatterFor($locale, $currency, $format, $amount, $expected);

        $this->assertSame($expected, $formatter->format($amount, false, $currency));
    }

    /**
     * @param array<string, mixed> $format
     */
    private function formatterFor(
        string $locale,
        string $currency,
        array $format,
        int|float $amount,
        string $expected
    ): MoneyFormatter {
        $priceCurrency = $this->createMock(PriceCurrencyInterface::class);
        $priceCurrency->method('format')->willReturnCallback(
            function (
                mixed $received,
                bool $container,
                int $precision,
                mixed $scope,
                ?string $code
            ) use ($amount, $expected, $format, $currency): string {
                $this->assertEqualsWithDelta($amount, (float)$received, 0.0000001);
                $this->assertFalse($container);
                $this->assertSame($format['precision'], $precision);
                $this->assertSame($currency, $code);

                return $expected;
            }
        );

        $localeFormat = $this->createMock(FormatInterface::class);
        $localeFormat->method('getPriceFormat')->willReturnCallback(
            fn(?string $requestedLocale, ?string $requestedCurrency): array
                => $requestedLocale === $locale && $requestedCurrency === $currency ? $format : []
        );

        $resolver = $this->createMock(ResolverInterface::class);
        $resolver->method('getLocale')->willReturn($locale);

        return new MoneyFormatter(
            $priceCurrency,
            $localeFormat,
            $resolver,
            $this->createMock(StoreManagerInterface::class)
        );
    }
}
