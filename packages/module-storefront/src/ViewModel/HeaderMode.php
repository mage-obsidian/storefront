<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\ViewModel;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\Store\Model\ScopeInterface;
use MageObsidian\Storefront\Model\Header\Mode;

class HeaderMode implements ArgumentInterface
{
    public const string CONFIG_PATH = 'mage_obsidian/storefront/header_mode';

    public function __construct(private readonly ScopeConfigInterface $scopeConfig)
    {
    }

    public function getMode(): Mode
    {
        $value = $this->scopeConfig->getValue(self::CONFIG_PATH, ScopeInterface::SCOPE_STORE);

        return Mode::fromConfig(is_scalar($value) ? (string)$value : null);
    }

    public function isNative(): bool
    {
        return $this->getMode() === Mode::Native;
    }

    public function isIslands(): bool
    {
        return $this->getMode() === Mode::Islands;
    }
}
