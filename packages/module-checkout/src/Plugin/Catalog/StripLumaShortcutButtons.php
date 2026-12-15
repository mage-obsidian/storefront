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
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;
use Throwable;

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
        try {
            $layout = $block->getLayout();
            $name = (string)$block->getNameInLayout();

            for ($depth = 0; $name !== '' && $depth < self::MAX_DEPTH; $depth++) {
                if (in_array($name, $this->containers, true)) {
                    return true;
                }
                $name = (string)$layout->getParentName($name);
            }
        } catch (Throwable) {
            return false;
        }

        return false;
    }
}
