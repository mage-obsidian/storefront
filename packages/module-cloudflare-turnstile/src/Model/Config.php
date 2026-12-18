<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Model;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Store\Model\ScopeInterface;

class Config
{
    public const string TYPE = 'turnstile';

    public const string CAPTCHA_TYPE = 'frontend_' . self::TYPE;

    private const string PATH = 'recaptcha_frontend/type_turnstile/';

    private const string TYPE_FOR_PATH = 'recaptcha_frontend/type_for';

    private const array THEMES = ['auto', 'light', 'dark'];

    private const array SIZES = ['normal', 'flexible', 'compact'];

    public function __construct(private readonly ScopeConfigInterface $scopeConfig)
    {
    }

    public function siteKey(): string
    {
        return trim((string)$this->scopeConfig->getValue(self::PATH . 'public_key', ScopeInterface::SCOPE_WEBSITE));
    }

    public function secretKey(): string
    {
        return trim((string)$this->scopeConfig->getValue(self::PATH . 'private_key', ScopeInterface::SCOPE_WEBSITE));
    }

    public function theme(): string
    {
        $theme = (string)$this->scopeConfig->getValue(self::PATH . 'theme', ScopeInterface::SCOPE_WEBSITE);

        return in_array($theme, self::THEMES, true) ? $theme : 'auto';
    }

    public function size(): string
    {
        $size = (string)$this->scopeConfig->getValue(self::PATH . 'size', ScopeInterface::SCOPE_WEBSITE);

        return in_array($size, self::SIZES, true) ? $size : 'normal';
    }

    public function language(): string
    {
        return trim((string)$this->scopeConfig->getValue(self::PATH . 'lang', ScopeInterface::SCOPE_STORE));
    }

    public function failureMessage(): string
    {
        return trim(
            (string)$this->scopeConfig->getValue(self::PATH . 'validation_failure_message', ScopeInterface::SCOPE_STORE)
        );
    }

    public function isSelectedForAnyForm(): bool
    {
        $types = $this->scopeConfig->getValue(self::TYPE_FOR_PATH, ScopeInterface::SCOPE_WEBSITE);

        return is_array($types) && in_array(self::TYPE, $types, true) && $this->siteKey() !== '';
    }
}
