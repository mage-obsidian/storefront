<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Model\Payment;

use Magento\Framework\View\Element\AbstractBlock;
use Magento\Framework\View\LayoutInterface;
use MageObsidian\Checkout\Model\Payment\HeaderAllowlist;
use MageObsidian\Checkout\Model\Payment\RendererDescriptors;
use MageObsidian\Checkout\Model\Payment\ScriptPolicy;
use MageObsidian\Checkout\ViewModel\PaymentRenderer;
use MageObsidian\ModernFrontend\ViewModel\ViteResolver;
use PHPUnit\Framework\TestCase;

class RendererDescriptorsTest extends TestCase
{
    private function viteResolver(): ViteResolver
    {
        $resolver = $this->createStub(ViteResolver::class);
        $resolver->method('resolveComponentPath')->willReturnCallback(
            static fn (string $name): string => 'https://shop.test/static/vite/'
                . str_replace('::', '/components/', $name) . '.js'
        );

        return $resolver;
    }

    private function blockWith(mixed $renderer): AbstractBlock
    {
        $block = $this->createStub(AbstractBlock::class);
        $block->method('getData')->willReturnCallback(
            static fn (string $key = '') => $key === RendererDescriptors::ARGUMENT ? $renderer : null
        );

        return $block;
    }

    private function layout(array $blocksByName): LayoutInterface
    {
        $layout = $this->createStub(LayoutInterface::class);
        $layout->method('getChildNames')->willReturn(array_keys($blocksByName));
        $layout->method('getBlock')->willReturnCallback(
            static fn (string $name) => $blocksByName[$name] ?? false
        );

        return $layout;
    }

    public function testEachDeclaredMethodCodeGetsItsComponentUrl(): void
    {
        $descriptors = new RendererDescriptors($this->viteResolver());
        $layout = $this->layout([
            'probe.renderer' => $this->blockWith(
                new PaymentRenderer(
                    ['verification_probe', 'verification_probe_vault'],
                    'Verification_PaymentProbe::payment/ProbeMethod'
                )
            ),
        ]);

        $this->assertSame(
            [
                'verification_probe' => [
                    'component' => 'https://shop.test/static/vite/Verification_PaymentProbe/components/payment/ProbeMethod.js',
                ],
                'verification_probe_vault' => [
                    'component' => 'https://shop.test/static/vite/Verification_PaymentProbe/components/payment/ProbeMethod.js',
                ],
            ],
            $descriptors->collect($layout)
        );
    }

    public function testABlockDroppedByIfconfigContributesNothing(): void
    {
        $descriptors = new RendererDescriptors($this->viteResolver());
        $layout = $this->createStub(LayoutInterface::class);
        $layout->method('getChildNames')->willReturn(['probe.renderer']);
        $layout->method('getBlock')->willReturn(false);

        $this->assertSame([], $descriptors->collect($layout));
    }

    public function testABlockWithoutARendererArgumentContributesNothing(): void
    {
        $descriptors = new RendererDescriptors($this->viteResolver());
        $layout = $this->layout(['plain.block' => $this->blockWith(null)]);

        $this->assertSame([], $descriptors->collect($layout));
    }

    public function testARelativeReferenceIsRefusedInsteadOfResolved(): void
    {
        $resolver = $this->createMock(ViteResolver::class);
        $resolver->expects($this->never())->method('resolveComponentPath');

        $descriptors = new RendererDescriptors($resolver);
        $layout = $this->layout([
            'probe.renderer' => $this->blockWith(new PaymentRenderer(['verification_probe'], 'payment/ProbeMethod')),
        ]);

        $this->assertSame([], $descriptors->collect($layout));
    }

    public function testOneBrokenDeclarationDoesNotHideTheRest(): void
    {
        $descriptors = new RendererDescriptors($this->viteResolver());
        $layout = $this->layout([
            'broken.renderer' => $this->blockWith(new PaymentRenderer([], 'Vendor_Module::payment/Broken')),
            'probe.renderer' => $this->blockWith(
                new PaymentRenderer(['verification_probe'], 'Verification_PaymentProbe::payment/ProbeMethod')
            ),
        ]);

        $this->assertSame(['verification_probe'], array_keys($descriptors->collect($layout)));
    }

    public function testAMethodSpecificRendererBeatsTheOneDeclaredAfterIt(): void
    {
        $descriptors = new RendererDescriptors($this->viteResolver());
        $layout = $this->layout([
            'gateway.saved_cards' => $this->blockWith(
                new PaymentRenderer(['acme_cc_vault'], 'Acme_Gateway::payment/AcmeCards')
            ),
            'obsidian.vault.saved_cards' => $this->blockWith(
                new PaymentRenderer(['acme_cc_vault', 'other_cc_vault'], 'MageObsidian_Vault::payment/SavedCards')
            ),
        ]);

        $collected = $descriptors->collect($layout);

        $this->assertStringContainsString('Acme_Gateway', $collected['acme_cc_vault']['component']);
        $this->assertStringContainsString('MageObsidian_Vault', $collected['other_cc_vault']['component']);
    }

    private function v2Descriptors(): RendererDescriptors
    {
        return new RendererDescriptors(
            $this->viteResolver(),
            new ScriptPolicy(['https://js.gateway.test']),
            new HeaderAllowlist(['X-Idempotency-Key'])
        );
    }

    public function testAV1RendererKeepsItsComponentOnlyDescriptor(): void
    {
        $layout = $this->layout([
            'probe.renderer' => $this->blockWith(new PaymentRenderer(['probe'], 'Verification_PaymentProbe::payment/Probe')),
        ]);

        $this->assertSame(['component'], array_keys($this->v2Descriptors()->collect($layout)['probe']));
    }

    public function testAV2RendererPublishesItsScriptsHeadersAndProviders(): void
    {
        $layout = $this->layout([
            'gateway.renderer' => $this->blockWith(new PaymentRenderer(
                ['gateway'],
                'Acme_Gateway::payment/Gateway',
                [['src' => 'https://js.gateway.test/sdk.js', 'reason' => 'Dynamic SDK', 'required' => true]],
                ['gateway_config_provider'],
                ['X-Idempotency-Key', 'Authorization']
            )),
        ]);

        $descriptor = $this->v2Descriptors()->collect($layout)['gateway'];

        $this->assertSame(
            [['src' => 'https://js.gateway.test/sdk.js', 'required' => true, 'reason' => 'Dynamic SDK']],
            $descriptor['scripts']
        );
        $this->assertSame(['X-Idempotency-Key'], $descriptor['placeOrderHeaders']);
        $this->assertSame(['gateway_config_provider'], $descriptor['storeScopedProviders']);
    }

    public function testAMethodWhoseRequiredScriptBreaksThePolicyIsNotDescribed(): void
    {
        $layout = $this->layout([
            'gateway.renderer' => $this->blockWith(new PaymentRenderer(
                ['gateway'],
                'Acme_Gateway::payment/Gateway',
                [['src' => 'https://evil.test/sdk.js', 'reason' => 'Dynamic SDK', 'required' => true]]
            )),
            'probe.renderer' => $this->blockWith(new PaymentRenderer(['probe'], 'Verification_PaymentProbe::payment/Probe')),
        ]);

        $this->assertSame(['probe'], array_keys($this->v2Descriptors()->collect($layout)));
    }

    public function testAnOptionalScriptThatBreaksThePolicyOnlyLosesTheScript(): void
    {
        $layout = $this->layout([
            'gateway.renderer' => $this->blockWith(new PaymentRenderer(
                ['gateway'],
                'Acme_Gateway::payment/Gateway',
                [['src' => 'https://evil.test/sdk.js', 'reason' => 'Dynamic SDK']]
            )),
        ]);

        $this->assertArrayNotHasKey('scripts', $this->v2Descriptors()->collect($layout)['gateway']);
    }
}
