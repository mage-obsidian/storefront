<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Plugin\Catalog;

use Magento\Catalog\Block\ShortcutButtons;
use Magento\Framework\View\LayoutInterface;
use MageObsidian\Checkout\Plugin\Catalog\StripLumaShortcutButtons;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;
use PHPUnit\Framework\TestCase;

class StripLumaShortcutButtonsTest extends TestCase
{
    private const string LUMA = '<div data-mage-init=\'{"paypalCheckout":{}}\'></div>';

    private function detector(bool $obsidian): ObsidianThemeDetector
    {
        $detector = $this->createStub(ObsidianThemeDetector::class);
        $detector->method('isActive')->willReturn($obsidian);

        return $detector;
    }

    private function block(string $name, array $parents): ShortcutButtons
    {
        $layout = $this->createStub(LayoutInterface::class);
        $layout->method('getParentName')->willReturnCallback(
            static fn (string $child) => $parents[$child] ?? false
        );
        $block = $this->createStub(ShortcutButtons::class);
        $block->method('getLayout')->willReturn($layout);
        $block->method('getNameInLayout')->willReturn($name);

        return $block;
    }

    private function proceed(int &$calls): callable
    {
        return static function () use (&$calls): string {
            $calls++;

            return self::LUMA;
        };
    }

    public function testItSuppressesTheLumaMarkupInCartExtraActionsUnderObsidian(): void
    {
        $calls = 0;
        $plugin = new StripLumaShortcutButtons($this->detector(true));
        $block = $this->block('checkout.cart.shortcut.buttons', ['checkout.cart.shortcut.buttons' => 'cart.extra_actions']);

        $this->assertSame('', $plugin->aroundToHtml($block, $this->proceed($calls)(...)));
    }

    public function testItNeverRendersTheContainerItSuppresses(): void
    {
        $calls = 0;
        $plugin = new StripLumaShortcutButtons($this->detector(true));
        $block = $this->block('shortcut', ['shortcut' => 'cart.extra_actions']);

        $plugin->aroundToHtml($block, fn (): string => $this->proceed($calls)());

        $this->assertSame(0, $calls);
    }

    public function testItFindsTheContainerAmongTheAncestors(): void
    {
        $plugin = new StripLumaShortcutButtons($this->detector(true));
        $block = $this->block('shortcut', ['shortcut' => 'wrapper', 'wrapper' => 'cart.extra_actions']);

        $this->assertSame('', $plugin->aroundToHtml($block, static fn (): string => self::LUMA));
    }

    public function testItLeavesLumaMarkupAloneOutsideAnObsidianTheme(): void
    {
        $plugin = new StripLumaShortcutButtons($this->detector(false));
        $block = $this->block('shortcut', ['shortcut' => 'cart.extra_actions']);

        $this->assertSame(self::LUMA, $plugin->aroundToHtml($block, static fn (): string => self::LUMA));
    }

    public function testItLeavesOtherShortcutContainersAlone(): void
    {
        $plugin = new StripLumaShortcutButtons($this->detector(true));
        $block = $this->block('product.shortcut', ['product.shortcut' => 'product.info.addto']);

        $this->assertSame(self::LUMA, $plugin->aroundToHtml($block, static fn (): string => self::LUMA));
    }

    public function testTheContainersAreConfigurable(): void
    {
        $plugin = new StripLumaShortcutButtons($this->detector(true), ['product.info.addto']);
        $block = $this->block('product.shortcut', ['product.shortcut' => 'product.info.addto']);

        $this->assertSame('', $plugin->aroundToHtml($block, static fn (): string => self::LUMA));
    }

    public function testABlockWithoutALayoutIsLeftAlone(): void
    {
        $plugin = new StripLumaShortcutButtons($this->detector(true));
        $block = $this->createStub(ShortcutButtons::class);

        $this->assertSame(self::LUMA, $plugin->aroundToHtml($block, static fn (): string => self::LUMA));
    }

    public function testACyclicLayoutDoesNotLoopForever(): void
    {
        $plugin = new StripLumaShortcutButtons($this->detector(true));
        $block = $this->block('a', ['a' => 'b', 'b' => 'a']);

        $this->assertSame(self::LUMA, $plugin->aroundToHtml($block, static fn (): string => self::LUMA));
    }
}
