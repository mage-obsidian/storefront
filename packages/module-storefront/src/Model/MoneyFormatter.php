<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model;

use Magento\Framework\Locale\FormatInterface;
use Magento\Framework\Locale\ResolverInterface;
use Magento\Framework\Pricing\PriceCurrencyInterface;
use Magento\Store\Model\Store;
use Magento\Store\Model\StoreManagerInterface;
use Throwable;

class MoneyFormatter
{
    /**
     * @var array<string, int>
     */
    private array $precisions = [];

    public function __construct(
        private readonly PriceCurrencyInterface $priceCurrency,
        private readonly FormatInterface $localeFormat,
        private readonly ResolverInterface $localeResolver,
        private readonly StoreManagerInterface $storeManager
    ) {
    }

    public function format(mixed $amount, bool $includeContainer = true, ?string $currencyCode = null): string
    {
        return (string)$this->priceCurrency->format(
            $amount,
            $includeContainer,
            $this->precision($currencyCode),
            null,
            $currencyCode
        );
    }

    public function precision(?string $currencyCode = null): int
    {
        try {
            $code = $currencyCode !== null && $currencyCode !== '' ? $currencyCode : $this->currentCurrencyCode();
            $locale = (string)$this->localeResolver->getLocale();
            $key = $locale . '|' . $code;
            if (!isset($this->precisions[$key])) {
                $this->precisions[$key] = $this->precisionOf(
                    $this->priceFormat($this->localeFormat->getPriceFormat(...), $locale, $code)
                );
            }

            return $this->precisions[$key];
        } catch (Throwable) {
            return PriceCurrencyInterface::DEFAULT_PRECISION;
        }
    }

    private function priceFormat(callable $formatter, string $locale, string $currencyCode): mixed
    {
        return $formatter($locale, $currencyCode !== '' ? $currencyCode : null);
    }

    private function currentCurrencyCode(): string
    {
        $store = $this->storeManager->getStore();

        return $store instanceof Store ? (string)$store->getCurrentCurrencyCode() : '';
    }

    private function precisionOf(mixed $priceFormat): int
    {
        if (!is_array($priceFormat) || !isset($priceFormat['precision']) || !is_numeric($priceFormat['precision'])) {
            return PriceCurrencyInterface::DEFAULT_PRECISION;
        }

        return max(0, (int)$priceFormat['precision']);
    }
}
