<?php
/**
 * This file is part of the MageObsidian - Sales project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Sales\Test\Unit\Plugin\Order;

use Magento\Framework\DataObject;
use Magento\Sales\Block\Order\Totals;
use Magento\Sales\Model\Order\Pdf\Config;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;
use MageObsidian\Sales\Plugin\Order\ApplyTotalRowPolicy;
use MageObsidian\Storefront\Model\Totals\PdfTotals;
use MageObsidian\Storefront\Model\Totals\TotalRowPolicy;
use PHPUnit\Framework\TestCase;

class ApplyTotalRowPolicyTest extends TestCase
{
    private const array PDF = [
        'subtotal' => ['title' => 'Subtotal', 'display_zero' => 'true', 'sort_order' => '100'],
        'shipping' => ['title' => 'Shipping & Handling', 'display_zero' => 'false', 'sort_order' => '400'],
        'grand_total' => ['title' => 'Grand Total', 'display_zero' => 'true', 'sort_order' => '900'],
    ];

    private function plugin(bool $obsidian = true, array $policy = []): ApplyTotalRowPolicy
    {
        $config = $this->createStub(Config::class);
        $config->method('getTotals')->willReturn(self::PDF);
        $detector = $this->createStub(ObsidianThemeDetector::class);
        $detector->method('isActive')->willReturn($obsidian);

        return new ApplyTotalRowPolicy(new TotalRowPolicy(new PdfTotals($config), ...$policy), $detector);
    }

    private function total(string $code, float $value, string $label): DataObject
    {
        return new DataObject(['code' => $code, 'label' => $label, 'value' => $value]);
    }

    public function testItDropsTheRowsThePolicyHidesAndKeepsTheKeys(): void
    {
        $totals = [
            'subtotal' => $this->total('subtotal', 10.0, 'Subtotal'),
            'shipping' => $this->total('shipping', 0.0, 'Shipping'),
            'grand_total' => $this->total('grand_total', 10.0, 'Grand Total'),
        ];

        $result = $this->plugin()->afterGetTotals($this->createStub(Totals::class), $totals);

        $this->assertSame(['subtotal', 'grand_total'], array_keys($result));
    }

    public function testItAppliesTheStoreLabels(): void
    {
        $totals = ['subtotal' => $this->total('subtotal', 10.0, 'Subtotal')];

        $result = $this->plugin(true, ['labels' => ['subtotal' => 'Items total']])
            ->afterGetTotals($this->createStub(Totals::class), $totals);

        $this->assertSame('Items total', $result['subtotal']->getLabel());
    }

    public function testItLeavesALabelTheStoreDidNotTouchAlone(): void
    {
        $original = $this->total('subtotal', 10.0, 'Subtotal');

        $result = $this->plugin()->afterGetTotals($this->createStub(Totals::class), ['subtotal' => $original]);

        $this->assertSame($original, $result['subtotal']);
        $this->assertSame('Subtotal', $result['subtotal']->getLabel());
    }

    public function testItOrdersTheRowsLikePdfXml(): void
    {
        $totals = [
            'grand_total' => $this->total('grand_total', 12.0, 'Grand Total'),
            'subtotal' => $this->total('subtotal', 10.0, 'Subtotal'),
            'shipping' => $this->total('shipping', 2.0, 'Shipping'),
        ];

        $result = $this->plugin()->afterGetTotals($this->createStub(Totals::class), $totals);

        $this->assertSame(['subtotal', 'shipping', 'grand_total'], array_keys($result));
    }

    public function testItDoesNothingOutsideAnObsidianTheme(): void
    {
        $totals = ['shipping' => $this->total('shipping', 0.0, 'Shipping')];

        $this->assertSame($totals, $this->plugin(false)->afterGetTotals($this->createStub(Totals::class), $totals));
    }

    public function testItLeavesAnEmptyOrUnexpectedResultAlone(): void
    {
        $plugin = $this->plugin();
        $block = $this->createStub(Totals::class);

        $this->assertSame([], $plugin->afterGetTotals($block, []));
        $this->assertNull($plugin->afterGetTotals($block, null));
        $this->assertSame(['x' => 'not an object'], $plugin->afterGetTotals($block, ['x' => 'not an object']));
    }
}
