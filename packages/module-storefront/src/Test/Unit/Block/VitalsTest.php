<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Block;

use Magento\Framework\View\Element\Context;
use Magento\Framework\View\Helper\SecureHtmlRenderer;
use MageObsidian\ModernFrontend\ViewModel\ViteResolver;
use MageObsidian\Storefront\Block\Vitals;
use MageObsidian\Storefront\ViewModel\Vitals as VitalsViewModel;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

class VitalsTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Context::class)) {
            $this->markTestSkipped('Magento framework is not available in this runtime.');
        }
    }

    private function render(VitalsViewModel $viewModel, ViteResolver $resolver, SecureHtmlRenderer $renderer): string
    {
        $block = new Vitals($this->createStub(Context::class), $viewModel, $resolver, $renderer);

        return (string)(new ReflectionMethod($block, '_toHtml'))->invoke($block);
    }

    public function testRendersNothingWhileMeasurementIsOff(): void
    {
        $viewModel = $this->createStub(VitalsViewModel::class);
        $viewModel->method('isEnabled')->willReturn(false);
        $resolver = $this->createMock(ViteResolver::class);
        $resolver->expects($this->never())->method('getViteFileUrl');
        $renderer = $this->createMock(SecureHtmlRenderer::class);
        $renderer->expects($this->never())->method('renderTag');

        self::assertSame('', $this->render($viewModel, $resolver, $renderer));
    }

    public function testRendersNothingForAZeroSample(): void
    {
        $viewModel = $this->createStub(VitalsViewModel::class);
        $viewModel->method('isEnabled')->willReturn(true);
        $viewModel->method('getSampleRate')->willReturn(0);
        $renderer = $this->createMock(SecureHtmlRenderer::class);
        $renderer->expects($this->never())->method('renderTag');

        self::assertSame('', $this->render($viewModel, $this->createStub(ViteResolver::class), $renderer));
    }

    public function testRendersTheConfigurationThenTheModuleScript(): void
    {
        $viewModel = $this->createStub(VitalsViewModel::class);
        $viewModel->method('isEnabled')->willReturn(true);
        $viewModel->method('getSampleRate')->willReturn(100);
        $viewModel->method('getConfigJson')->willReturn('{"sampleRate":100}');

        $resolver = $this->createMock(ViteResolver::class);
        $resolver->method('getViteFileUrl')
            ->with('MageObsidian_Storefront::js/vitals')
            ->willReturn('/static/generated/MageObsidian_Storefront/js/vitals.js');
        $resolver->method('getIntegrityAttributes')
            ->willReturn(['integrity' => 'sha384-vitals', 'crossorigin' => 'anonymous']);

        $calls = [];
        $renderer = $this->createMock(SecureHtmlRenderer::class);
        $renderer->method('renderTag')->willReturnCallback(
            static function (string $tag, array $attributes, ?string $content, bool $textContent) use (&$calls): string {
                $calls[] = [$tag, $attributes, $content, $textContent];

                return '<' . $attributes['type'] . '>';
            }
        );

        $html = $this->render($viewModel, $resolver, $renderer);

        self::assertSame('<application/json><module>', $html);
        self::assertSame(
            [
                ['script', ['type' => 'application/json', 'data-vitals-config' => 'true'], '{"sampleRate":100}', false],
                [
                    'script',
                    [
                        'type' => 'module',
                        'src' => '/static/generated/MageObsidian_Storefront/js/vitals.js',
                        'fetchpriority' => 'low',
                        'integrity' => 'sha384-vitals',
                        'crossorigin' => 'anonymous',
                    ],
                    '',
                    false,
                ],
            ],
            $calls
        );
    }
}
