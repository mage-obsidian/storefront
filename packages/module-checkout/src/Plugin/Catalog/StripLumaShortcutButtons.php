<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Plugin\Catalog;

use Closure;
use Magento\Catalog\Block\ShortcutButtons;
use Magento\Framework\View\LayoutInterface;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;

class StripLumaShortcutButtons
{
    private const int MAX_DEPTH = 32;

    public function __construct(
        private readonly ObsidianThemeDetector $themeDetector,
        private readonly array $containers = ['cart.extra_actions']
    ) {
    }

    public function aroundToHtml(ShortcutButtons $subject, Closure $proceed): string
    {
        if ($this->themeDetector->isActive() && $this->isInsideDeclaredContainer($subject)) {
            return '';
        }

        return (string)$proceed();
    }

    private function isInsideDeclaredContainer(ShortcutButtons $block): bool
    {
        $layout = $block->getLayout();
        $name = $block->getNameInLayout();
        if (!$layout instanceof LayoutInterface || !is_string($name) || $name === '') {
            return false;
        }

        for ($depth = 0; $depth < self::MAX_DEPTH; $depth++) {
            if (in_array($name, $this->containers, true)) {
                return true;
            }
            $parent = $layout->getParentName($name);
            if (!is_string($parent) || $parent === '') {
                return false;
            }
            $name = $parent;
        }

        return false;
    }
}
