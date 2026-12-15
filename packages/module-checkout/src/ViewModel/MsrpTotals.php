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
use Magento\Framework\ObjectManagerInterface;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\Quote\Model\Quote;
use Throwable;

class MsrpTotals implements ArgumentInterface
{
    private const string MODULE = 'Magento_Msrp';

    private bool $resolved = false;

    private ?object $config = null;

    private ?object $msrp = null;

    public function __construct(
        private readonly ModuleManager $moduleManager,
        private readonly ObjectManagerInterface $objectManager,
        private readonly string $configClass = 'Magento\Msrp\Model\Config',
        private readonly string $msrpClass = 'Magento\Msrp\Model\Quote\Msrp'
    ) {
    }

    public function isAvailable(): bool
    {
        if (!$this->moduleManager->isEnabled(self::MODULE)) {
            return false;
        }

        $this->resolveCollaborators();

        return $this->config !== null && $this->msrp !== null;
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

    private function resolveCollaborators(): void
    {
        if ($this->resolved) {
            return;
        }
        $this->resolved = true;

        if (!class_exists($this->configClass) || !class_exists($this->msrpClass)) {
            return;
        }

        try {
            $config = $this->objectManager->get($this->configClass);
            $msrp = $this->objectManager->get($this->msrpClass);
            if (is_object($config) && is_object($msrp)) {
                $this->config = $config;
                $this->msrp = $msrp;
            }
        } catch (Throwable) {
            $this->config = null;
            $this->msrp = null;
        }
    }
}
