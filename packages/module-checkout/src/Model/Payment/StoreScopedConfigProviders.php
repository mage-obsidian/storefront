<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Model\Payment;

use Magento\Checkout\Model\CompositeConfigProvider;
use Magento\Checkout\Model\ConfigProviderInterface;
use MageObsidian\Checkout\Model\Shell\Gate;
use Throwable;

class StoreScopedConfigProviders extends CompositeConfigProvider
{
    public function __construct(
        private readonly array $configProviders,
        private readonly Gate $gate,
        private readonly array $excluded = [],
        private readonly array $storeScoped = []
    ) {
        parent::__construct($configProviders);
    }

    public function getConfig(): array
    {
        $config = [];
        $cacheable = $this->gate->isCacheable();

        foreach ($this->configProviders as $name => $provider) {
            if (!$provider instanceof ConfigProviderInterface || !$this->includes((string)$name, $cacheable)) {
                continue;
            }
            try {
                $config = array_merge_recursive($config, (array)$provider->getConfig());
            } catch (Throwable) {
                continue;
            }
        }

        return $config;
    }

    private function includes(string $name, bool $cacheable): bool
    {
        if ($cacheable) {
            return in_array($name, $this->storeScoped, true);
        }

        return !in_array($name, $this->excluded, true);
    }
}
