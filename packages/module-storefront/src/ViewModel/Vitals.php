<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\ViewModel;

use Magento\Cookie\Helper\Cookie as CookieHelper;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\Store\Model\ScopeInterface;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Storefront\Model\PageTypeResolver;
use Throwable;

class Vitals implements ArgumentInterface
{
    public const string CONFIG_ENABLED = 'mage_obsidian/vitals/enabled';
    public const string CONFIG_SAMPLE_RATE = 'mage_obsidian/vitals/sample_rate';

    public const int DEFAULT_SAMPLE_RATE = 100;

    public function __construct(
        private readonly ScopeConfigInterface $scopeConfig,
        private readonly PageTypeResolver $pageTypeResolver,
        private readonly CookieHelper $cookieHelper,
        private readonly StoreManagerInterface $storeManager
    ) {
    }

    public function isEnabled(): bool
    {
        return $this->scopeConfig->isSetFlag(self::CONFIG_ENABLED, ScopeInterface::SCOPE_STORE);
    }

    public function getSampleRate(): int
    {
        $value = $this->scopeConfig->getValue(self::CONFIG_SAMPLE_RATE, ScopeInterface::SCOPE_STORE);
        if (!is_numeric($value)) {
            return self::DEFAULT_SAMPLE_RATE;
        }

        return max(0, min(100, (int)$value));
    }

    public function getConfig(): array
    {
        return [
            'sampleRate' => $this->getSampleRate(),
            'pageType' => $this->pageTypeResolver->resolve()->value,
            'consent' => [
                'isCookieRestrictionModeEnabled' => $this->isCookieRestrictionEnabled(),
                'currentWebsite' => $this->getWebsiteId(),
                'cookieName' => CookieHelper::IS_USER_ALLOWED_SAVE_COOKIE,
            ],
        ];
    }

    public function getConfigJson(): string
    {
        return json_encode(
            $this->getConfig(),
            JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_HEX_AMP | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR
        );
    }

    private function isCookieRestrictionEnabled(): bool
    {
        try {
            return (bool)$this->cookieHelper->isCookieRestrictionModeEnabled();
        } catch (Throwable) {
            return false;
        }
    }

    private function getWebsiteId(): int
    {
        try {
            return (int)$this->storeManager->getWebsite()->getId();
        } catch (Throwable) {
            return 1;
        }
    }
}
