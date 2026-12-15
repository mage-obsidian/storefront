<?php
/**
 * This file is part of the MageObsidian - Customer project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Customer\ViewModel;

use Magento\Customer\Model\Session;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\LoginAsCustomerApi\Api\ConfigInterface as LoginAsCustomerConfig;
use Magento\LoginAsCustomerAssistance\Api\ConfigInterface as AssistanceConfig;
use Magento\LoginAsCustomerAssistance\Api\IsAssistanceEnabledInterface;
use Throwable;

class ShoppingAssistance implements ArgumentInterface
{
    public function __construct(
        private readonly LoginAsCustomerConfig $config,
        private readonly AssistanceConfig $assistanceConfig,
        private readonly IsAssistanceEnabledInterface $isAssistanceEnabled,
        private readonly Session $session
    ) {
    }

    public function isLoginAsCustomerEnabled(): bool
    {
        try {
            return $this->config->isEnabled();
        } catch (Throwable) {
            return false;
        }
    }

    public function isAssistanceAllowed(): bool
    {
        $customerId = (int)$this->session->getId();
        if ($customerId <= 0) {
            return false;
        }

        try {
            return $this->isAssistanceEnabled->execute($customerId);
        } catch (Throwable) {
            return false;
        }
    }

    public function getAllowedValue(): int
    {
        return IsAssistanceEnabledInterface::ALLOWED;
    }

    public function getDeniedValue(): int
    {
        return IsAssistanceEnabledInterface::DENIED;
    }

    public function getCurrentValue(): int
    {
        return $this->isAssistanceAllowed() ? $this->getAllowedValue() : $this->getDeniedValue();
    }

    public function shouldShowReconfirmationNotice(): bool
    {
        return $this->isLoginAsCustomerEnabled()
            && (int)$this->session->getId() > 0
            && !$this->isAssistanceAllowed();
    }

    public function getAssistanceCheckboxTitle(): string
    {
        return $this->assistanceConfig->getShoppingAssistanceCheckboxTitle();
    }

    public function getAssistanceCheckboxTooltip(): string
    {
        return $this->assistanceConfig->getShoppingAssistanceCheckboxTooltip();
    }
}
