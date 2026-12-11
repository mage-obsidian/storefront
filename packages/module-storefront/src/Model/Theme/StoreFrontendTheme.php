<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Theme;

use Magento\Framework\App\Area;
use Magento\Framework\View\Design\Theme\FlyweightFactory;
use Magento\Framework\View\DesignInterface;
use MageObsidian\ModernFrontend\Api\ConfigManagerInterface;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;
use Psr\Log\LoggerInterface;
use Throwable;

class StoreFrontendTheme
{
    public function __construct(
        private readonly ObsidianThemeDetector $themeDetector,
        private readonly DesignInterface $design,
        private readonly FlyweightFactory $themes,
        private readonly ConfigManagerInterface $configManager,
        private readonly LoggerInterface $logger
    ) {
    }

    public function isObsidian(): bool
    {
        if ($this->themeDetector->isActive()) {
            return true;
        }

        try {
            $themeId = $this->design->getConfigurationDesignTheme(Area::AREA_FRONTEND);
            if (!$themeId) {
                return false;
            }

            $themeCode = (string) $this->themes->create($themeId, Area::AREA_FRONTEND)->getCode();

            return $themeCode !== '' && $this->configManager->isThemeEnabled($themeCode);
        } catch (Throwable $e) {
            $this->logger->warning(
                'MageObsidian: could not resolve the store frontend theme: ' . $e->getMessage()
            );

            return false;
        }
    }
}
