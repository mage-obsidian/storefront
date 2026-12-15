<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Plugin\CustomerData;

use Magento\Checkout\CustomerData\Cart;
use MageObsidian\Checkout\Plugin\CustomerData\StripLumaExtraActions;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;
use PHPUnit\Framework\TestCase;

class StripLumaExtraActionsTest extends TestCase
{
    public function testOmitsExtraActionsFromCartSectionUnderObsidianTheme(): void
    {
        $detector = $this->createStub(ObsidianThemeDetector::class);
        $detector->method('isActive')->willReturn(true);
        $plugin = new StripLumaExtraActions($detector);

        $section = $plugin->afterGetSectionData(
            $this->createStub(Cart::class),
            [
                'summary_count' => 2,
                'items' => [['item_id' => 10]],
                'extra_actions' => '<div data-mage-init=\'{"paypalCheckout":{}}\'></div>',
            ]
        );

        $this->assertSame(['summary_count' => 2, 'items' => [['item_id' => 10]]], $section);
        $this->assertArrayNotHasKey('extra_actions', $section);
    }

    public function testPreservesExtraActionsOutsideObsidianTheme(): void
    {
        $detector = $this->createStub(ObsidianThemeDetector::class);
        $detector->method('isActive')->willReturn(false);
        $plugin = new StripLumaExtraActions($detector);
        $payload = [
            'summary_count' => 1,
            'extra_actions' => '<div data-mage-init=\'{"paypalCheckout":{}}\'></div>',
        ];

        $this->assertSame($payload, $plugin->afterGetSectionData($this->createStub(Cart::class), $payload));
    }
}
