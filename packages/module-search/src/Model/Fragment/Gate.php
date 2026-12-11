<?php
/**
 * This file is part of the MageObsidian - Search project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Search\Model\Fragment;

use Magento\Framework\App\ObjectManager;
use Magento\Framework\App\Request\Http as HttpRequest;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;
use MageObsidian\Search\Model\Config;

/**
 * The single answer to "is this request being served as fragments?".
 *
 * Reading the flag is deliberately the first thing evaluated: it also strips the
 * parameter, and that has to happen whether or not the fragment path is taken.
 */
class Gate
{
    private readonly ObsidianThemeDetector $themeDetector;

    public function __construct(
        private readonly RequestFlag $requestFlag,
        private readonly Config $config,
        private readonly SectionPool $sectionPool,
        private readonly HttpRequest $request,
        ?ObsidianThemeDetector $themeDetector = null
    ) {
        $this->themeDetector = $themeDetector ?? ObjectManager::getInstance()->get(ObsidianThemeDetector::class);
    }

    public function isRequested(): bool
    {
        if (!$this->themeDetector->isActive()) {
            return false;
        }

        return $this->requestFlag->consume()
            && $this->config->areFragmentsEnabled()
            && $this->sectionPool->isServable($this->request->getFullActionName());
    }
}
