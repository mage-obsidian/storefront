<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\ViewModel;

use Magento\Checkout\Model\Session;
use Magento\Cookie\Helper\Cookie as CookieHelper;
use Magento\Framework\Module\Manager as ModuleManager;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\GoogleGtag\Model\Config\GtagConfig;
use Magento\Store\Model\StoreManagerInterface;

class GoogleAds implements ArgumentInterface
{
    public const string DEPRECATED_SINCE = '4.5.0';
    public const string REMOVED_IN = '5.0.0';
    public const string REPLACEMENT_PACKAGE = 'mage-obsidian/module-google-analytics';

    private const string REPLACEMENT_MODULE = 'MageObsidian_GoogleAnalytics';

    public function __construct(
        private readonly GtagConfig $config,
        private readonly CookieHelper $cookies,
        private readonly StoreManagerInterface $stores,
        private readonly Session $session,
        private readonly ?ModuleManager $moduleManager = null
    ) {
    }

    public function tag(): array
    {
        if ($this->isReplacementActive() || !$this->config->isGoogleAdwordsConfigurable()) {
            return [];
        }

        return [
            'isCookieRestrictionModeEnabled' => (bool)$this->cookies->isCookieRestrictionModeEnabled(),
            'currentWebsite' => (int)$this->stores->getWebsite()->getId(),
            'cookieName' => CookieHelper::IS_USER_ALLOWED_SAVE_COOKIE,
            'conversionId' => $this->config->getConversionId(),
            'src' => $this->config->getConversionGtagGlobalSiteTagSrc(),
        ];
    }

    public function conversion(): array
    {
        $tag = $this->tag();
        if ($tag === [] || !$this->config->isGoogleAdwordsActive()) {
            return $tag;
        }

        $order = $this->session->getLastRealOrder();
        if (!$order->getId()) {
            return $tag;
        }

        return $tag + [
            'conversion' => [
                'sendTo' => $this->config->getConversionId() . '/' . $this->config->getConversionLabel(),
                'value' => round((float)$order->getGrandTotal(), 2),
                'currency' => (string)$order->getOrderCurrencyCode(),
                'transactionId' => (string)$order->getIncrementId(),
            ],
        ];
    }

    private function isReplacementActive(): bool
    {
        return $this->moduleManager?->isEnabled(self::REPLACEMENT_MODULE) === true;
    }
}
