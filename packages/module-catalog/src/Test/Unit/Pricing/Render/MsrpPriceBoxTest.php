<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Test\Unit\Pricing\Render;

use Magento\Msrp\Pricing\Render\PriceBox;
use MageObsidian\Catalog\Pricing\Render\MsrpPriceBox;
use PHPUnit\Framework\TestCase;

class MsrpPriceBoxTest extends TestCase
{
    public function testItIsThePlatformMsrpBoxBehindOurOwnClassName(): void
    {
        if (!class_exists(PriceBox::class)) {
            $this->markTestSkipped('Magento Msrp is not available in this runtime.');
        }

        $this->assertTrue(is_subclass_of(MsrpPriceBox::class, PriceBox::class));
    }

    public function testTheLayoutNamesOurClassAndNoOptionalModuleClass(): void
    {
        $layout = (string)file_get_contents(dirname(__DIR__, 4) . '/view/frontend/layout/catalog_product_prices.xml');

        $this->assertStringContainsString('MageObsidian\Catalog\Pricing\Render\MsrpPriceBox', $layout);
        $this->assertStringNotContainsString('Magento\Msrp\\', $layout);
    }
}
