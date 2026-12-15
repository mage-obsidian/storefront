<?php
/**
 * This file is part of the MageObsidian - Search project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Search\Model\Fragment\SectionGate;

use Magento\Catalog\Model\Category;
use Magento\Framework\App\RequestInterface;
use Magento\Framework\Registry;
use MageObsidian\Search\Api\Fragment\SectionGateInterface;

class PageDisplayModeGate implements SectionGateInterface
{
    public function __construct(
        private readonly Registry $registry,
        private readonly array $sections = ['listing', 'products', 'navigation', 'filters']
    ) {
    }

    public function isAllowed(string $sectionName, RequestInterface $request): bool
    {
        if (!in_array($sectionName, $this->sections, true)) {
            return true;
        }

        $category = $this->registry->registry('current_category');

        return !$category instanceof Category || $category->getDisplayMode() !== Category::DM_PAGE;
    }
}
