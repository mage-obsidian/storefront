<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Kit;

use Magento\Checkout\Model\ConfigProviderInterface;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\View\Element\AbstractBlock;
use Magento\Framework\View\LayoutInterface;
use Magento\Payment\Api\Data\PaymentMethodInterface;
use Magento\Payment\Api\PaymentMethodListInterface;
use Magento\Store\Api\Data\StoreInterface;
use Magento\Store\Model\StoreManagerInterface;
use MageObsidian\Checkout\Model\Payment\HeaderAllowlist;
use MageObsidian\Checkout\Model\Payment\MethodConfig;
use MageObsidian\Checkout\Model\Payment\NeedsOwnUi;
use MageObsidian\Checkout\Model\Payment\RendererDescriptors;
use MageObsidian\Checkout\Model\Payment\ScriptPolicy;
use MageObsidian\Checkout\Model\Payment\StoreScopedConfigProviders;
use MageObsidian\Checkout\Model\Payment\Withdrawn;
use MageObsidian\Checkout\Model\Shell\Gate;
use MageObsidian\Checkout\ViewModel\PaymentRenderer;
use MageObsidian\ModernFrontend\ViewModel\ViteResolver;
use Psr\Log\LoggerInterface;

trait PaymentContractKit
{
    private const string KIT_STATIC_BASE = 'https://shop.test/static/vite/';

    protected function kitRenderer(
        array $methodCodes,
        string $component,
        array $scripts = [],
        array $storeScopedProviders = [],
        array $placeOrderHeaders = []
    ): PaymentRenderer {
        return new PaymentRenderer($methodCodes, $component, $scripts, $storeScopedProviders, $placeOrderHeaders);
    }

    protected function kitDescriptors(
        array $renderers,
        array $scriptOrigins = [],
        array $headerAllowlist = []
    ): array {
        $resolver = $this->createStub(ViteResolver::class);
        $resolver->method('resolveComponentPath')->willReturnCallback(
            static fn (string $name): string => self::KIT_STATIC_BASE . str_replace('::', '/components/', $name) . '.js'
        );

        $blocks = [];
        foreach (array_values($renderers) as $index => $renderer) {
            $block = $this->createStub(AbstractBlock::class);
            $block->method('getData')->willReturnCallback(
                static fn (string $key = '') => $key === RendererDescriptors::ARGUMENT ? $renderer : null
            );
            $blocks['kit.renderer.' . $index] = $block;
        }

        $layout = $this->createStub(LayoutInterface::class);
        $layout->method('getChildNames')->willReturn(array_keys($blocks));
        $layout->method('getBlock')->willReturnCallback(static fn (string $name) => $blocks[$name] ?? false);

        return (new RendererDescriptors(
            $resolver,
            new ScriptPolicy($scriptOrigins),
            new HeaderAllowlist($headerAllowlist)
        ))->collect($layout);
    }

    protected function kitMethodConfig(array $payment, array $activeCodes, array $keyAliases = []): array
    {
        $providers = $this->createStub(ConfigProviderInterface::class);
        $providers->method('getConfig')->willReturn(['payment' => $payment]);

        return (new MethodConfig(
            $providers,
            $this->kitMethodList(array_fill_keys($activeCodes, '')),
            $this->kitStoreManager(),
            $keyAliases
        ))->getConfig();
    }

    protected function kitStoreScopedConfig(
        array $providers,
        array $storeScoped = [],
        array $excluded = [],
        bool $cacheable = true,
        array $renderers = []
    ): array {
        $gate = $this->createStub(Gate::class);
        $gate->method('isCacheable')->willReturn($cacheable);

        return (new StoreScopedConfigProviders($providers, $excluded, $storeScoped, $gate, $renderers))->getConfig();
    }

    protected function kitConfigProvider(array $config): ConfigProviderInterface
    {
        $provider = $this->createStub(ConfigProviderInterface::class);
        $provider->method('getConfig')->willReturn($config);

        return $provider;
    }

    protected function kitWithdrawn(
        array $needsOwnUi,
        array $activeMethods,
        array $renderedCodes,
        bool $enabled = true
    ): array {
        $declares = $this->createStub(NeedsOwnUi::class);
        $declares->method('declares')->willReturnCallback(
            static fn (string $code): bool => in_array($code, $needsOwnUi, true)
        );
        $scopeConfig = $this->createStub(ScopeConfigInterface::class);
        $scopeConfig->method('isSetFlag')->willReturn($enabled);

        return (new Withdrawn(
            $declares,
            $this->kitMethodList($activeMethods),
            $this->kitStoreManager(),
            $scopeConfig,
            $this->createStub(LoggerInterface::class)
        ))->codes($renderedCodes);
    }

    protected function assertDescriptorHonoursContractV2(array $descriptor): void
    {
        $this->assertArrayHasKey('component', $descriptor);
        $this->assertStringStartsWith('https://', $descriptor['component']);
        $this->assertEmpty(array_diff(
            array_keys($descriptor),
            ['component', 'scripts', 'placeOrderHeaders', 'storeScopedProviders']
        ));

        foreach ($descriptor['scripts'] ?? [] as $script) {
            $this->assertStringStartsWith('https://', $script['src']);
            $this->assertIsBool($script['required']);
            $this->assertTrue(
                isset($script['integrity']) xor isset($script['reason']),
                'A script carries either an SRI hash or the reason it has none.'
            );
        }
    }

    private function kitMethodList(array $titlesByCode): PaymentMethodListInterface
    {
        $methods = [];
        foreach ($titlesByCode as $code => $title) {
            $method = $this->createStub(PaymentMethodInterface::class);
            $method->method('getCode')->willReturn((string)$code);
            $method->method('getTitle')->willReturn((string)$title);
            $methods[] = $method;
        }
        $list = $this->createStub(PaymentMethodListInterface::class);
        $list->method('getActiveList')->willReturn($methods);

        return $list;
    }

    private function kitStoreManager(): StoreManagerInterface
    {
        $store = $this->createStub(StoreInterface::class);
        $store->method('getId')->willReturn(1);
        $manager = $this->createStub(StoreManagerInterface::class);
        $manager->method('getStore')->willReturn($store);

        return $manager;
    }
}
