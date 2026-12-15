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
use MageObsidian\Storefront\Block\AnalyticsDom;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

class AnalyticsDomTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Context::class)) {
            $this->markTestSkipped('Magento framework is not available in this runtime.');
        }
    }

    public function testEmitsTheAnalyticsDomModuleScript(): void
    {
        $resolver = $this->createMock(ViteResolver::class);
        $resolver->expects($this->once())
            ->method('getViteFileUrl')
            ->with('MageObsidian_Storefront::js/analytics-dom')
            ->willReturn('/static/generated/MageObsidian_Storefront/js/analytics-dom.js');
        $resolver->method('getIntegrityAttributes')
            ->with('MageObsidian_Storefront::js/analytics-dom')
            ->willReturn(['integrity' => 'sha384-dom', 'crossorigin' => 'anonymous']);

        $renderer = $this->createMock(SecureHtmlRenderer::class);
        $renderer->expects($this->once())
            ->method('renderTag')
            ->with(
                'script',
                [
                    'type' => 'module',
                    'src' => '/static/generated/MageObsidian_Storefront/js/analytics-dom.js',
                    'fetchpriority' => 'low',
                    'integrity' => 'sha384-dom',
                    'crossorigin' => 'anonymous',
                ],
                '',
                false
            )
            ->willReturn('<script type="module" src="/static/generated/MageObsidian_Storefront/js/analytics-dom.js"></script>');

        $block = new AnalyticsDom($this->createStub(Context::class), $resolver, $renderer);

        $this->assertSame(
            '<script type="module" src="/static/generated/MageObsidian_Storefront/js/analytics-dom.js"></script>',
            (string)(new ReflectionMethod($block, '_toHtml'))->invoke($block)
        );
    }
}
