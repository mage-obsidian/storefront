<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Model\Payment;

use Magento\Checkout\Model\ConfigProviderInterface;
use Magento\Framework\App\ObjectManager;
use Magento\Framework\ObjectManagerInterface;
use MageObsidian\Checkout\Model\Payment\StoreScopedConfigProviders;
use MageObsidian\Checkout\ViewModel\PaymentRenderer;
use MageObsidian\Checkout\Model\Shell\Gate;
use PHPUnit\Framework\TestCase;
use RuntimeException;

class StoreScopedConfigProvidersTest extends TestCase
{
    private function provider(array $config): ConfigProviderInterface
    {
        $provider = $this->createStub(ConfigProviderInterface::class);
        $provider->method('getConfig')->willReturn($config);

        return $provider;
    }

    private function gate(bool $cacheable): Gate
    {
        $gate = $this->createStub(Gate::class);
        $gate->method('isCacheable')->willReturn($cacheable);

        return $gate;
    }

    private function untouchable(): ConfigProviderInterface
    {
        $provider = $this->createMock(ConfigProviderInterface::class);
        $provider->expects($this->never())->method('getConfig');

        return $provider;
    }

    public function testAnExcludedProviderIsNeverAsked(): void
    {
        $providers = new StoreScopedConfigProviders(
            [
                'checkout_default_config_provider' => $this->untouchable(),
                'offline_payment_checkmo_config_provider' => $this->provider(['payment' => ['checkmo' => ['x' => 1]]]),
            ],
            ['checkout_default_config_provider'],
            gate: $this->gate(false)
        );

        $this->assertSame(['payment' => ['checkmo' => ['x' => 1]]], $providers->getConfig());
    }

    public function testTheRestSurviveAProviderThatThrows(): void
    {
        $broken = $this->createStub(ConfigProviderInterface::class);
        $broken->method('getConfig')->willThrowException(new RuntimeException('gateway is down'));

        $providers = new StoreScopedConfigProviders(
            [
                'broken' => $broken,
                'offline_payment_checkmo_config_provider' => $this->provider(['payment' => ['checkmo' => ['x' => 1]]]),
            ],
            gate: $this->gate(false)
        );

        $this->assertSame(['payment' => ['checkmo' => ['x' => 1]]], $providers->getConfig());
    }

    public function testEveryProviderIsMergedWhenNoneIsExcluded(): void
    {
        $providers = new StoreScopedConfigProviders(
            [
                'a' => $this->provider(['payment' => ['checkmo' => ['x' => 1]]]),
                'b' => $this->provider(['payment' => ['free' => ['y' => 2]]]),
            ],
            gate: $this->gate(false)
        );

        $this->assertSame(
            ['payment' => ['checkmo' => ['x' => 1], 'free' => ['y' => 2]]],
            $providers->getConfig()
        );
    }

    public function testACacheableShellOnlyAsksTheProvidersDeclaredStoreScoped(): void
    {
        $providers = new StoreScopedConfigProviders(
            [
                'paypal_billing_agreement_config_provider' => $this->untouchable(),
                'offline_payment_checkmo_config_provider' => $this->provider(['payment' => ['checkmo' => ['x' => 1]]]),
            ],
            storeScoped: ['offline_payment_checkmo_config_provider'],
            gate: $this->gate(true)
        );

        $this->assertSame(['payment' => ['checkmo' => ['x' => 1]]], $providers->getConfig());
    }

    public function testACacheableShellAsksAProviderADeclaredRendererMarksStoreScoped(): void
    {
        $providers = new StoreScopedConfigProviders(
            [
                'gateway_config_provider' => $this->provider(['payment' => ['gateway' => ['x' => 1]]]),
                'other_config_provider' => $this->untouchable(),
            ],
            gate: $this->gate(true),
            renderers: [new PaymentRenderer(['gateway'], 'Acme_Gateway::payment/Gateway', [], ['gateway_config_provider'])]
        );

        $this->assertSame(['payment' => ['gateway' => ['x' => 1]]], $providers->getConfig());
    }

    public function testARendererCannotAdmitAnExcludedProviderToTheCacheableShell(): void
    {
        $providers = new StoreScopedConfigProviders(
            ['vault_cards_config_provider' => $this->untouchable()],
            excluded: ['vault_cards_config_provider'],
            gate: $this->gate(true),
            renderers: [new PaymentRenderer(['gateway'], 'Acme_Gateway::payment/Gateway', [], ['vault_cards_config_provider'])]
        );

        $this->assertSame([], $providers->getConfig());
    }

    public function testARendererMayDeclareAProviderByClass(): void
    {
        $provider = $this->provider(['payment' => ['gateway' => ['x' => 1]]]);
        $providers = new StoreScopedConfigProviders(
            ['anything' => $provider],
            gate: $this->gate(true),
            renderers: [new PaymentRenderer(['gateway'], 'Acme_Gateway::payment/Gateway', [], [ConfigProviderInterface::class])]
        );

        $this->assertSame(['payment' => ['gateway' => ['x' => 1]]], $providers->getConfig());
    }

    public function testACacheableShellAsksNoProviderWhenNoneIsDeclaredStoreScoped(): void
    {
        $providers = new StoreScopedConfigProviders(
            ['offline_payment_checkmo_config_provider' => $this->untouchable()],
            gate: $this->gate(true)
        );

        $this->assertSame([], $providers->getConfig());
    }

    public function testAnUncachedCheckoutStillAsksTheProvidersNotDeclaredStoreScoped(): void
    {
        $providers = new StoreScopedConfigProviders(
            [
                'paypal_billing_agreement_config_provider' => $this->provider(
                    ['payment' => ['paypalBillingAgreement' => ['agreements' => [7 => 'ref']]]]
                ),
            ],
            storeScoped: ['offline_payment_checkmo_config_provider'],
            gate: $this->gate(false)
        );

        $this->assertSame(
            ['payment' => ['paypalBillingAgreement' => ['agreements' => [7 => 'ref']]]],
            $providers->getConfig()
        );
    }

    public function testTheFrontendDeclaresOnlyStoreScopedProvidersForTheCacheableShell(): void
    {
        $di = simplexml_load_file(__DIR__ . '/../../../../etc/frontend/di.xml');
        $items = $di->xpath(
            '//type[@name="' . StoreScopedConfigProviders::class . '"]/arguments/argument[@name="storeScoped"]/item'
        );

        $this->assertSame(
            [
                'ccform',
                'cc_card_config_provider',
                'offline_payment_instructions_config_provider',
                'offline_payment_checkmo_config_provider',
            ],
            array_map(static fn (\SimpleXMLElement $item): string => (string)$item, $items)
        );
    }

    public function testResolvesTheGateItselfWhenAnOlderCallerOmitsIt(): void
    {
        $objectManager = $this->createMock(ObjectManagerInterface::class);
        $objectManager->expects($this->once())
            ->method('get')
            ->with(Gate::class)
            ->willReturn($this->gate(true));
        ObjectManager::setInstance($objectManager);

        $providers = new StoreScopedConfigProviders(
            ['paypal_billing_agreement_config_provider' => $this->untouchable()],
            ['checkout_default_config_provider']
        );

        $this->assertSame([], $providers->getConfig());
    }
}
