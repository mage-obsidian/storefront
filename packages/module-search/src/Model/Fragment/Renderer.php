<?php
/**
 * This file is part of the MageObsidian - Search project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Search\Model\Fragment;

use Magento\Framework\App\RequestInterface;
use Magento\Framework\View\LayoutInterface;
use MageObsidian\Search\Exception\FragmentUnavailableException;

class Renderer
{
    public function __construct(private readonly SectionPool $sectionPool)
    {
    }

    public function isServable(string $actionName, RequestInterface $request): bool
    {
        return $this->sectionPool->isServable($actionName, $request);
    }

    public function render(LayoutInterface $layout, string $actionName, ?RequestInterface $request = null): array
    {
        $rendered = [];

        foreach ($this->sectionPool->get($actionName, $request) as $section => $blockName) {
            $block = $layout->getBlock($blockName);
            if (!$block) {
                throw new FragmentUnavailableException(
                    __('Listing fragment section "%1" expects block "%2", which the layout did not produce.', $section, $blockName)
                );
            }
            $rendered[$section] = $block->toHtml();
        }

        return $rendered;
    }
}
