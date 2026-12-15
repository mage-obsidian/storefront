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
use Magento\GoogleAdwords\Helper\Data as AdwordsHelper;
use Magento\Store\Model\StoreManagerInterface;
use Throwable;

class LegacyAdsConfig implements ArgumentInterface
{
    public const string CONVERSION_HOST = 'www.googleadservices.com';

    public function __construct(
        private readonly AdwordsHelper $helper,
        private readonly CookieHelper $cookieHelper,
        private readonly StoreManagerInterface $storeManager
    ) {
    }

    public static function permittedConversionSource(string $src): ?string
    {
        $trimmed = trim($src);
        if ($trimmed === '') {
            return null;
        }
        if (preg_match('~^https://([a-z0-9.-]+)(?:[/?#].*)?$~i', $trimmed, $matches) !== 1) {
            return null;
        }

        return strtolower($matches[1]) === self::CONVERSION_HOST ? $trimmed : null;
    }

    public function isEnabled(): bool
    {
        return $this->toArray() !== [];
    }

    public function toArray(): array
    {
        try {
            if (!$this->helper->isGoogleAdwordsActive()) {
                return [];
            }

            $src = self::permittedConversionSource((string)$this->helper->getConversionJsSrc());
            if ($src === null) {
                return [];
            }

            $variables = [
                'google_conversion_id' => $this->helper->getConversionId(),
                'google_conversion_language' => (string)$this->helper->getConversionLanguage(),
                'google_conversion_format' => (string)$this->helper->getConversionFormat(),
                'google_conversion_color' => (string)$this->helper->getConversionColor(),
                'google_conversion_label' => (string)$this->helper->getConversionLabel(),
                'google_conversion_value' => (float)$this->helper->getConversionValue(),
            ];

            $sendCurrency = (bool)$this->helper->hasSendConversionValueCurrency();
            if ($sendCurrency) {
                $currency = $this->helper->getConversionValueCurrency();
                if (is_string($currency) && $currency !== '') {
                    $variables['google_conversion_currency'] = $currency;
                }
            }

            return [
                'consent' => [
                    'isCookieRestrictionModeEnabled' => (bool)$this->cookieHelper->isCookieRestrictionModeEnabled(),
                    'currentWebsite' => (int)$this->storeManager->getWebsite()->getId(),
                    'cookieName' => CookieHelper::IS_USER_ALLOWED_SAVE_COOKIE,
                ],
                'src' => $src,
                'dynamicValue' => (bool)$this->helper->isDynamicConversionValue(),
                'sendCurrency' => $sendCurrency,
                'variables' => $variables,
            ];
        } catch (Throwable) {
            return [];
        }
    }

    public function toJson(): string
    {
        $payload = $this->toArray();
        if ($payload === []) {
            return '';
        }

        return json_encode(
            $payload,
            JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_HEX_AMP | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR
        );
    }

    public function pixelUrl(): string
    {
        try {
            if (!$this->helper->isGoogleAdwordsActive() || $this->cookieHelper->isUserNotAllowSaveCookie()) {
                return '';
            }

            return self::permittedConversionSource((string)$this->helper->getConversionImgSrc()) ?? '';
        } catch (Throwable) {
            return '';
        }
    }
}
