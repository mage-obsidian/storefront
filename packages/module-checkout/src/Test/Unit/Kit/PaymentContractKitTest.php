<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Kit;

use MageObsidian\Checkout\Test\Kit\PaymentContractKit;
use PHPUnit\Framework\TestCase;

class PaymentContractKitTest extends TestCase
{
    use PaymentContractKit;

    private const array ORIGINS = ['https://js.gateway.test'];

    public function testAGatewayRendererYieldsAV2Descriptor(): void
    {
        $descriptors = $this->kitDescriptors(
            [
                $this->kitRenderer(
                    ['gateway'],
                    'Acme_Gateway::payment/Gateway',
                    [['src' => 'https://js.gateway.test/sdk.js', 'reason' => 'Dynamic SDK', 'required' => true]],
                    ['gateway_config_provider'],
                    ['X-Idempotency-Key']
                ),
            ],
            self::ORIGINS,
            ['X-Idempotency-Key']
        );

        $this->assertSame(['gateway'], array_keys($descriptors));
        $this->assertDescriptorHonoursContractV2($descriptors['gateway']);
    }

    public function testAV1RendererStillHonoursTheContract(): void
    {
        $descriptors = $this->kitDescriptors([$this->kitRenderer(['probe'], 'Verification_Probe::payment/Probe')]);

        $this->assertDescriptorHonoursContractV2($descriptors['probe']);
    }

    public function testTheMethodConfigIsPublishedUnderTheCanonicalCode(): void
    {
        $config = $this->kitMethodConfig(
            ['paypalExpress' => ['clientId' => 'abc']],
            ['paypal_express'],
            ['paypalExpress' => 'paypal_express']
        );

        $this->assertSame(['paypal_express' => ['clientId' => 'abc']], $config);
    }

    public function testTheCacheableHalfTakesOnlyDeclaredProviders(): void
    {
        $config = $this->kitStoreScopedConfig(
            [
                'gateway_config_provider' => $this->kitConfigProvider(['payment' => ['gateway' => ['x' => 1]]]),
                'private_config_provider' => $this->kitConfigProvider(['payment' => ['private' => ['y' => 2]]]),
            ],
            renderers: [$this->kitRenderer(['gateway'], 'Acme_Gateway::payment/Gateway', [], ['gateway_config_provider'])]
        );

        $this->assertSame(['payment' => ['gateway' => ['x' => 1]]], $config);
    }

    public function testAMethodThatNeedsItsOwnUiAndHasNoRendererIsWithdrawn(): void
    {
        $this->assertSame(
            ['gateway'],
            $this->kitWithdrawn(['gateway', 'checkmo'], ['gateway' => 'Gateway', 'checkmo' => 'Check'], ['checkmo'])
        );
    }
}
