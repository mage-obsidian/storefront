<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Plugin\Cart;

use Magento\Checkout\Block\Cart\Totals;
use Magento\Framework\DataObject;
use Magento\Sales\Model\Order\Pdf\Config;
use MageObsidian\Checkout\Plugin\Cart\ApplyTotalRowPolicy;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;
use MageObsidian\Storefront\Model\Totals\PdfTotals;
use MageObsidian\Storefront\Model\Totals\TotalRowPolicy;
use PHPUnit\Framework\TestCase;

class ApplyTotalRowPolicyTest extends TestCase
{
    private const array PDF = [
        'subtotal' => ['title' => 'Subtotal', 'display_zero' => 'true', 'sort_order' => '100'],
        'discount' => ['title' => 'Discount', 'display_zero' => 'false', 'sort_order' => '200'],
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

    private function total(string $code, float $value, string $title): DataObject
    {
        return new DataObject(['code' => $code, 'title' => $title, 'value' => $value]);
    }

    public function testItDropsTheZeroRowsPdfXmlDoesNotDisplay(): void
    {
        $totals = [
            'subtotal' => $this->total('subtotal', 10.0, 'Subtotal'),
            'discount' => $this->total('discount', 0.0, 'Discount'),
            'grand_total' => $this->total('grand_total', 10.0, 'Grand Total'),
        ];

        $result = $this->plugin()->afterGetTotals($this->createStub(Totals::class), $totals);

        $this->assertSame(['subtotal', 'grand_total'], array_keys($result));
    }

    public function testItAppliesTheStoreLabelsToTheTitle(): void
    {
        $totals = ['grand_total' => $this->total('grand_total', 10.0, 'Grand Total')];

        $result = $this->plugin(true, ['labels' => ['grand_total' => 'You pay']])
            ->afterGetTotals($this->createStub(Totals::class), $totals);

        $this->assertSame('You pay', $result['grand_total']->getTitle());
    }

    public function testItAgreesWithTheOrderPageOnTheOrder(): void
    {
        $totals = [
            'grand_total' => $this->total('grand_total', 8.0, 'Grand Total'),
            'discount' => $this->total('discount', -2.0, 'Discount'),
            'subtotal' => $this->total('subtotal', 10.0, 'Subtotal'),
        ];

        $result = $this->plugin()->afterGetTotals($this->createStub(Totals::class), $totals);

        $this->assertSame(['subtotal', 'discount', 'grand_total'], array_keys($result));
    }

    public function testItDoesNothingOutsideAnObsidianTheme(): void
    {
        $totals = ['discount' => $this->total('discount', 0.0, 'Discount')];

        $this->assertSame($totals, $this->plugin(false)->afterGetTotals($this->createStub(Totals::class), $totals));
    }

    public function testItLeavesAnEmptyOrUnexpectedResultAlone(): void
    {
        $plugin = $this->plugin();
        $block = $this->createStub(Totals::class);

        $this->assertSame([], $plugin->afterGetTotals($block, []));
        $this->assertSame(['x' => 1], $plugin->afterGetTotals($block, ['x' => 1]));
    }
}
