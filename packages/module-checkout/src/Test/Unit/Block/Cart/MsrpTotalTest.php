<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Block\Cart;

use Magento\Checkout\Block\Cart\AbstractCart;
use Magento\Framework\View\Element\Template\Context;
use Magento\Framework\View\LayoutInterface;
use Magento\Quote\Model\Quote;
use MageObsidian\Checkout\Block\Cart\MsrpTotal;
use MageObsidian\Checkout\ViewModel\MsrpTotals;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

class MsrpTotalTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Context::class) || !class_exists(AbstractCart::class)) {
            $this->markTestSkipped('Magento framework and checkout are not available in this runtime.');
        }
    }

    private function block(?object $original, bool $applies): MsrpTotal
    {
        $layout = $this->createStub(LayoutInterface::class);
        $layout->method('getBlock')->with('checkout.cart.totals')->willReturn($original ?? false);

        $totals = $this->createStub(MsrpTotals::class);
        $totals->method('appliesTo')->willReturn($applies);

        $block = new MsrpTotal($this->createStub(Context::class), $totals, [
            'original_block_name' => 'checkout.cart.totals',
        ]);
        $block->setLayout($layout);

        return $block;
    }

    private function render(MsrpTotal $block): string
    {
        return (string)(new ReflectionMethod($block, '_toHtml'))->invoke($block);
    }

    private function original(): AbstractCart
    {
        $original = $this->createMock(AbstractCart::class);
        $original->method('getQuote')->willReturn($this->createStub(Quote::class));

        return $original;
    }

    public function testRendersNothingWhenTheOriginalTotalsBlockIsMissing(): void
    {
        $this->assertSame('', $this->render($this->block(null, true)));
    }

    public function testLeavesTheOriginalTotalsAloneWhenMsrpDoesNotApply(): void
    {
        $original = $this->original();
        $original->expects($this->never())->method('setTemplate');

        $this->assertSame('', $this->render($this->block($original, false)));
    }

    public function testBlanksTheOriginalTotalsWhenMsrpApplies(): void
    {
        $original = $this->original();
        $original->expects($this->once())->method('setTemplate')->with('');

        $this->render($this->block($original, true));
    }
}
