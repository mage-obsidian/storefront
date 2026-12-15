<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Layout;

use PHPUnit\Framework\TestCase;
use SimpleXMLElement;
use Twig\Environment;
use Twig\Loader\ArrayLoader;

class CheckoutSuccessLayoutTest extends TestCase
{
    private const string LAYOUT = __DIR__ . '/../../../view/frontend/layout/checkout_onepage_success.xml';

    private const string TEMPLATE = __DIR__ . '/../../../view/frontend/templates/checkout/result-details.twig';

    private function region(): SimpleXMLElement
    {
        $xml = new SimpleXMLElement((string)file_get_contents(self::LAYOUT));
        $blocks = $xml->xpath('//block[@name="checkout.result.details"]');

        $this->assertIsArray($blocks);
        $this->assertCount(1, $blocks);

        return $blocks[0];
    }

    private function render(string $children): string
    {
        $environment = new Environment(
            new ArrayLoader(['details' => (string)file_get_contents(self::TEMPLATE)]),
            ['cache' => false, 'autoescape' => 'html']
        );

        return $environment->render('details', ['block' => new class ($children) {
            public function __construct(private readonly string $children)
            {
            }

            public function getChildHtml(): string
            {
                return $this->children;
            }
        }]);
    }

    public function testTheResultDetailsRegionIsNeverCached(): void
    {
        $this->assertSame('false', (string)$this->region()['cacheable']);
    }

    public function testTheResultDetailsRegionSitsInTheContentOfThePageRightAfterTheSuccessBlock(): void
    {
        $region = $this->region();

        $this->assertSame('checkout.success', (string)$region['after']);
        $parent = $region->xpath('parent::*')[0];
        $this->assertSame('content', (string)$parent['name']);
    }

    public function testTheResultDetailsRegionRendersThroughItsOwnTemplate(): void
    {
        $this->assertSame(
            'MageObsidian_Checkout::checkout/result-details.twig',
            (string)$this->region()['template']
        );
    }

    public function testTheRegionWrapsWhatAMethodPutInIt(): void
    {
        $html = $this->render('<p data-bank-reference>0042-1337</p>');

        $this->assertStringContainsString('data-checkout-result-details', $html);
        $this->assertStringContainsString('<p data-bank-reference>0042-1337</p>', $html);
    }

    public function testAnEmptyRegionRendersNothing(): void
    {
        $this->assertSame('', trim($this->render("  \n ")));
    }
}
