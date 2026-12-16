<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model;

use Magento\Framework\App\Request\Http;

class PageTypeResolver
{
    public function __construct(
        private readonly Http $request
    ) {
    }

    public function resolve(): PageType
    {
        return PageType::fromActionName($this->request->getFullActionName());
    }
}
