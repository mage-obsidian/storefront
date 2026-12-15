<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\Cache;

use Magento\Framework\App\Cache\StateInterface;
use Magento\Framework\App\Cache\Type\Block as BlockCache;
use Magento\Framework\View\Element\Context as ElementContext;
use MageObsidian\Storefront\Model\Cache\BlockCacheGuard;
use PHPUnit\Framework\TestCase;

class BlockCacheGuardTest extends TestCase
{
    public function testConsultsElementContextCacheStateForBlockHtmlSafetyDuringStagingPreview(): void
    {
        $state = $this->createMock(StateInterface::class);
        $state->expects($this->exactly(2))
            ->method('isEnabled')
            ->with(BlockCache::TYPE_IDENTIFIER)
            ->willReturnOnConsecutiveCalls(true, false);

        $context = $this->createStub(ElementContext::class);
        $context->method('getCacheState')->willReturn($state);

        $guard = new BlockCacheGuard($context);

        $this->assertTrue($guard->isEnabled());
        $this->assertFalse($guard->isEnabled());
    }
}
