<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\ViewModel;

use Magento\Framework\View\Element\Block\ArgumentInterface;
use MageObsidian\CloudflareTurnstile\Model\Config;

class ProviderLoader implements ArgumentInterface
{
    public function __construct(private readonly Config $config)
    {
    }

    public function isNeeded(): bool
    {
        return $this->config->isSelectedForAnyForm();
    }
}
