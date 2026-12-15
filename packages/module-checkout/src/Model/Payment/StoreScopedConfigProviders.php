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
use Magento\Framework\App\ObjectManager;
use MageObsidian\Checkout\Api\PaymentRendererV2Interface;
use MageObsidian\Checkout\Model\Shell\Gate;
use Throwable;

class StoreScopedConfigProviders extends CompositeConfigProvider
{
    private readonly Gate $gate;

    public function __construct(
        private readonly array $configProviders,
        private readonly array $excluded = [],
        private readonly array $storeScoped = [],
        ?Gate $gate = null,
        private readonly array $renderers = []
    ) {
        parent::__construct($configProviders);
        $this->gate = $gate ?? ObjectManager::getInstance()->get(Gate::class);
    }

    public function getConfig(): array
    {
        $config = [];
        $cacheable = $this->gate->isCacheable();

        foreach ($this->configProviders as $name => $provider) {
            if (!$provider instanceof ConfigProviderInterface || !$this->includes((string)$name, $provider, $cacheable)) {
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

    private function includes(string $name, ConfigProviderInterface $provider, bool $cacheable): bool
    {
        if ($cacheable) {
            return in_array($name, $this->storeScoped, true)
                || (!in_array($name, $this->excluded, true) && $this->isDeclaredByRenderer($name, $provider));
        }

        return !in_array($name, $this->excluded, true);
    }

    private function isDeclaredByRenderer(string $name, ConfigProviderInterface $provider): bool
    {
        foreach ($this->renderers as $renderer) {
            if (!$renderer instanceof PaymentRendererV2Interface) {
                continue;
            }
            foreach ($renderer->getStoreScopedProviders() as $declared) {
                if ($declared === $name || (str_contains($declared, '\\') && $provider instanceof $declared)) {
                    return true;
                }
            }
        }

        return false;
    }
}
