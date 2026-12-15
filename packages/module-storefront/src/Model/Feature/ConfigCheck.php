<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Feature;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\Module\Manager as ModuleManager;
use Magento\Store\Model\ScopeInterface;
use MageObsidian\Storefront\Api\FeatureCheckInterface;

class ConfigCheck implements FeatureCheckInterface
{
    /**
     * @param array<int, string> $modules
     * @param array<int, string> $flags
     */
    public function __construct(
        private readonly ModuleManager $moduleManager,
        private readonly ScopeConfigInterface $scopeConfig,
        private readonly array $modules = [],
        private readonly array $flags = []
    ) {
    }

    public function isAvailable(): bool
    {
        if ($this->modules === [] && $this->flags === []) {
            return false;
        }

        foreach ($this->modules as $module) {
            if (!$this->moduleManager->isEnabled((string)$module)) {
                return false;
            }
        }

        foreach ($this->flags as $flag) {
            if (!$this->scopeConfig->isSetFlag((string)$flag, ScopeInterface::SCOPE_STORE)) {
                return false;
            }
        }

        return true;
    }
}
