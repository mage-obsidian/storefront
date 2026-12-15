<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Plugin\CustomerData;

use Magento\Checkout\CustomerData\Cart;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;

class StripLumaExtraActions
{
    public function __construct(
        private readonly ObsidianThemeDetector $themeDetector
    ) {
    }

    public function afterGetSectionData(Cart $subject, array $result): array
    {
        if ($this->themeDetector->isActive()) {
            unset($result['extra_actions']);
        }

        return $result;
    }
}
