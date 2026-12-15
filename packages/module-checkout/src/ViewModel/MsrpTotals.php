<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\ViewModel;

use Magento\Framework\Module\Manager as ModuleManager;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\Quote\Model\Quote;
use Throwable;

class MsrpTotals implements ArgumentInterface
{
    private const string MODULE = 'Magento_Msrp';

    public function __construct(
        private readonly ModuleManager $moduleManager,
        private readonly ?object $config = null,
        private readonly ?object $msrp = null
    ) {
    }

    public function isAvailable(): bool
    {
        return $this->config !== null
            && $this->msrp !== null
            && $this->moduleManager->isEnabled(self::MODULE);
    }

    public function appliesTo(?Quote $quote): bool
    {
        if ($quote === null || !$this->isAvailable()) {
            return false;
        }

        try {
            $quoteId = $quote->getId();
            if (!$this->canApply($quoteId) && $this->config?->isEnabled()) {
                $quote->collectTotals();
            }

            return $this->canApply($quoteId);
        } catch (Throwable) {
            return false;
        }
    }

    private function canApply(mixed $quoteId): bool
    {
        return $this->msrp?->getCanApplyMsrp($quoteId) === true;
    }
}
