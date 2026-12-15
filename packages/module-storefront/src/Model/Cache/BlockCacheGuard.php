<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Cache;

use Magento\Framework\App\Cache\StateInterface;
use Magento\Framework\App\Cache\Type\Block as BlockCache;
use Magento\Framework\View\Element\Context as ElementContext;

class BlockCacheGuard
{
    private readonly StateInterface $cacheState;

    public function __construct(
        ElementContext $context,
        ?StateInterface $cacheState = null
    ) {
        $this->cacheState = $cacheState ?? $context->getCacheState();
    }

    public function isEnabled(): bool
    {
        return (bool)$this->cacheState->isEnabled(BlockCache::TYPE_IDENTIFIER);
    }
}
