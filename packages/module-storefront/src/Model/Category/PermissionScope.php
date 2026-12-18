<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Category;

use Magento\Catalog\Model\Category;
use Magento\Customer\Model\Context as CustomerContext;
use Magento\Framework\App\Http\Context as HttpContext;
use Magento\Framework\Module\Manager as ModuleManager;

class PermissionScope
{
    public const string PERMISSIONS_MODULE = 'Magento_CatalogPermissions';

    public function __construct(
        private readonly ModuleManager $moduleManager,
        private readonly HttpContext $httpContext
    ) {
    }

    public function customerGroupKey(): ?string
    {
        if (!$this->moduleManager->isEnabled(self::PERMISSIONS_MODULE)) {
            return null;
        }

        $group = $this->httpContext->getValue(CustomerContext::CONTEXT_GROUP);

        return is_scalar($group) ? (string)$group : '';
    }

    public function isDenied(Category $category): bool
    {
        $active = $category->getData('is_active');

        return $active !== null && !(bool)(int)$active;
    }
}
