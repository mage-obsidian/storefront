<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\ViewModel;

use Magento\Framework\UrlInterface;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\Store\Model\StoreManagerInterface;
use Throwable;

/**
 * Currency switcher data source, consumed from Twig as
 * `block.getSwitcher().getItems()`. Lists the store's allowed currencies and
 * flags the active one.
 *
 * The native `directory/currency/switch` controller is a GET action, so a plain
 * link works — no POST or form key, unlike the legacy Luma template. A `uenc`
 * return param is added so the switch redirects back to the current page.
 * Renders only when more than one currency is allowed. A currency without a
 * valid exchange rate from the base currency is left out: switching to it
 * would price the whole catalog at zero.
 */
class CurrencySwitcher implements ArgumentInterface
{
    private const SWITCH_ROUTE = 'directory/currency/switch';

    public function __construct(
        private readonly StoreManagerInterface $storeManager,
        private readonly UrlInterface $url
    ) {
    }

    /**
     * Allowed currencies as switcher items, flagging the active one.
     *
     * @return array<int, array{label: string, url: string, current: bool}>
     */
    public function getItems(): array
    {
        try {
            $store = $this->storeManager->getStore();
            $current = (string)$store->getCurrentCurrencyCode();

            $items = [];
            $base = (string)$store->getBaseCurrencyCode();
            $baseCurrency = $store->getBaseCurrency();
            foreach ($store->getAvailableCurrencyCodes(true) as $code) {
                if ((string)$code !== $base && !$this->hasRate($baseCurrency, (string)$code)) {
                    continue;
                }
                $items[] = [
                    'label' => (string)$code,
                    'url' => $this->switchUrl((string)$code),
                    'current' => $code === $current,
                ];
            }

            return $items;
        } catch (Throwable) {
            return [];
        }
    }

    /**
     * Code of the active currency (the dropdown trigger).
     *
     * @return string
     */
    public function getCurrentLabel(): string
    {
        try {
            return (string)$this->storeManager->getStore()->getCurrentCurrencyCode();
        } catch (Throwable) {
            return '';
        }
    }

    /**
     * Whether there is more than one currency to switch between.
     *
     * @return bool
     */
    public function hasMultiple(): bool
    {
        return count($this->getItems()) > 1;
    }

    private function hasRate(mixed $baseCurrency, string $code): bool
    {
        try {
            $rate = $baseCurrency->getRate($code);
        } catch (Throwable) {
            return false;
        }

        return is_numeric($rate) && (float)$rate > 0.0;
    }

    private function switchUrl(string $code): string
    {
        return $this->url->getUrl(self::SWITCH_ROUTE, [
            '_query' => [
                'currency' => $code,
            ],
        ]);
    }
}
