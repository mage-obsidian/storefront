<?php
/**
 * This file is part of the MageObsidian - Sales project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Sales\ViewModel;

use Magento\Framework\Module\Manager as ModuleManager;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use MageObsidian\Storefront\Api\FeatureAvailabilityInterface;
use Throwable;

class OrderCancellation implements ArgumentInterface
{
    private const string UI_MODULE = 'Magento_OrderCancellationUi';

    public function __construct(
        private readonly ModuleManager $moduleManager,
        private readonly FeatureAvailabilityInterface $features,
        private readonly ?ArgumentInterface $config = null
    ) {
    }

    public function isEnabled(): bool
    {
        return $this->config !== null
            && $this->moduleManager->isEnabled(self::UI_MODULE)
            && $this->features->isAvailable('order_cancellation');
    }

    public function canCancel(int $orderId): bool
    {
        return $this->delegate('canCancel', $orderId, false) === true;
    }

    /**
     * @return array<int|string, mixed>
     */
    public function getCancellationReasons(int $orderId): array
    {
        $reasons = $this->delegate('getCancellationReasons', $orderId, []);

        return is_array($reasons) ? $reasons : [];
    }

    private function delegate(string $method, int $orderId, mixed $closed): mixed
    {
        if (!$this->isEnabled() || $this->config === null || !method_exists($this->config, $method)) {
            return $closed;
        }

        try {
            return $this->config->{$method}($orderId);
        } catch (Throwable) {
            return $closed;
        }
    }
}
