<?php
/**
 * This file is part of the MageObsidian - GoogleAnalytics project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\GoogleAnalytics\ViewModel;

use Magento\Cookie\Helper\Cookie as CookieHelper;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\GoogleGtag\Model\Config\GtagConfig;
use Magento\Store\Model\StoreManagerInterface;
use Throwable;

class GoogleAnalyticsConfig implements ArgumentInterface
{
    public const array ALLOWED_GOOGLE_HOSTS = [
        'www.googletagmanager.com',
        'www.googleadservices.com',
        'googleads.g.doubleclick.net',
    ];

    private const string GTAG_LIBRARY_BASE = 'https://www.googletagmanager.com/gtag/js?id=';

    public function __construct(
        private readonly GtagConfig $gtagConfig,
        private readonly CookieHelper $cookieHelper,
        private readonly StoreManagerInterface $storeManager
    ) {
    }

    public static function permittedSource(string $src): ?string
    {
        $trimmed = trim($src);
        if ($trimmed === '') {
            return null;
        }
        if (preg_match('~^https://([a-z0-9.-]+)(?:[/?#].*)?$~i', $trimmed, $matches) !== 1) {
            return null;
        }
        $host = strtolower($matches[1]);
        if (!in_array($host, self::ALLOWED_GOOGLE_HOSTS, true)) {
            return null;
        }

        return $trimmed;
    }

    public function isEnabled(): bool
    {
        $config = $this->toArray();

        return $config['ga4'] !== null || $config['ads'] !== null;
    }

    public function toArray(): array
    {
        return [
            'consent' => $this->consentConfig(),
            'ga4' => $this->ga4Config(),
            'ads' => $this->adsConfig(),
        ];
    }

    public function toJson(): string
    {
        if (!$this->isEnabled()) {
            return '';
        }

        return json_encode(
            $this->toArray(),
            JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_HEX_AMP | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR
        );
    }

    private function consentConfig(): array
    {
        try {
            $restricted = (bool)$this->cookieHelper->isCookieRestrictionModeEnabled();
        } catch (Throwable) {
            $restricted = false;
        }

        try {
            $websiteId = (int)$this->storeManager->getWebsite()->getId();
        } catch (Throwable) {
            $websiteId = 1;
        }

        return [
            'isCookieRestrictionModeEnabled' => $restricted,
            'currentWebsite' => $websiteId,
            'cookieName' => CookieHelper::IS_USER_ALLOWED_SAVE_COOKIE,
        ];
    }

    private function ga4Config(): ?array
    {
        try {
            if (!$this->gtagConfig->isGoogleAnalyticsAvailable()) {
                return null;
            }
            $measurementId = trim($this->gtagConfig->getMeasurementId());
            if ($measurementId === '') {
                return null;
            }
            $src = self::permittedSource(self::GTAG_LIBRARY_BASE . rawurlencode($measurementId));
            if ($src === null) {
                return null;
            }

            return [
                'measurementId' => $measurementId,
                'src' => $src,
            ];
        } catch (Throwable) {
            return null;
        }
    }

    private function adsConfig(): ?array
    {
        try {
            if (!$this->gtagConfig->isGoogleAdwordsConfigurable()) {
                return null;
            }
            $conversionId = trim($this->gtagConfig->getConversionId());
            if ($conversionId === '') {
                return null;
            }
            $src = self::permittedSource($this->gtagConfig->getConversionGtagGlobalSiteTagSrc());
            if ($src === null) {
                return null;
            }

            $conversionLabel = $this->gtagConfig->isGoogleAdwordsActive()
                ? trim((string)$this->gtagConfig->getConversionLabel())
                : '';

            return [
                'conversionId' => $conversionId,
                'conversionLabel' => $conversionLabel,
                'src' => $src,
            ];
        } catch (Throwable) {
            return null;
        }
    }
}
