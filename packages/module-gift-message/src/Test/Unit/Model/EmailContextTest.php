<?php
/**
 * This file is part of the MageObsidian - GiftMessage project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\GiftMessage\Test\Unit\Model;

use Magento\Framework\ObjectManagerInterface;
use MageObsidian\GiftMessage\Model\EmailContext;
use PHPUnit\Framework\TestCase;

class EmailContextTest extends TestCase
{
    protected function setUp(): void
    {
        if (!interface_exists(ObjectManagerInterface::class)) {
            $this->markTestSkipped('Magento framework is not available in this runtime.');
        }
    }

    private function context(object $renderContext): string
    {
        return $renderContext::class;
    }

    private function objectManagerReturning(object $renderContext): ObjectManagerInterface
    {
        $objectManager = $this->createMock(ObjectManagerInterface::class);
        $objectManager->method('get')->willReturn($renderContext);

        return $objectManager;
    }

    public function testReportsEmailWhileTheRenderContextIsInsideAnEmail(): void
    {
        $renderContext = new class {
            public function isEmail(): bool
            {
                return true;
            }
        };

        $context = new EmailContext(
            $this->objectManagerReturning($renderContext),
            $this->context($renderContext)
        );

        $this->assertTrue($context->isEmail());
    }

    public function testReportsWebWhileTheRenderContextIsOutsideAnEmail(): void
    {
        $renderContext = new class {
            public function isEmail(): bool
            {
                return false;
            }
        };

        $context = new EmailContext(
            $this->objectManagerReturning($renderContext),
            $this->context($renderContext)
        );

        $this->assertFalse($context->isEmail());
    }

    public function testIsNeverEmailWhenTheRenderContextClassIsNotInstalled(): void
    {
        $objectManager = $this->createMock(ObjectManagerInterface::class);
        $objectManager->expects($this->never())->method('get');

        $context = new EmailContext($objectManager, 'MageObsidian\\Missing\\RenderContext');

        $this->assertFalse($context->isEmail());
    }

    public function testIsNeverEmailWhenTheRenderContextCannotBeResolved(): void
    {
        $renderContext = new class {
            public function isEmail(): bool
            {
                return true;
            }
        };
        $objectManager = $this->createMock(ObjectManagerInterface::class);
        $objectManager->method('get')->willThrowException(new \RuntimeException('boom'));

        $context = new EmailContext($objectManager, $this->context($renderContext));

        $this->assertFalse($context->isEmail());
    }

    public function testIsNeverEmailWhenTheResolvedObjectHasNoIsEmail(): void
    {
        $renderContext = new class {
        };

        $context = new EmailContext(
            $this->objectManagerReturning($renderContext),
            $this->context($renderContext)
        );

        $this->assertFalse($context->isEmail());
    }
}
