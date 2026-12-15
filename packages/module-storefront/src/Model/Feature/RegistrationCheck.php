<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Feature;

use Magento\Customer\Model\Registration;
use Magento\Framework\Module\Manager as ModuleManager;
use MageObsidian\Storefront\Api\FeatureCheckInterface;

class RegistrationCheck implements FeatureCheckInterface
{
    public function __construct(
        private readonly ModuleManager $moduleManager,
        private readonly Registration $registration
    ) {
    }

    public function isAvailable(): bool
    {
        return $this->moduleManager->isEnabled('Magento_Customer') && $this->registration->isAllowed() === true;
    }
}
