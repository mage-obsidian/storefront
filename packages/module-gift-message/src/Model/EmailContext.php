<?php
/**
 * This file is part of the MageObsidian - GiftMessage project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\GiftMessage\Model;

use Magento\Framework\ObjectManagerInterface;
use Throwable;

class EmailContext
{
    private const string RENDER_CONTEXT = 'MageObsidian\\ModernFrontend\\Service\\RenderContext';

    public function __construct(
        private readonly ObjectManagerInterface $objectManager,
        private readonly string $renderContextClass = self::RENDER_CONTEXT
    ) {
    }

    public function isEmail(): bool
    {
        if (!class_exists($this->renderContextClass)) {
            return false;
        }

        try {
            $context = $this->objectManager->get($this->renderContextClass);

            return method_exists($context, 'isEmail') && $context->isEmail() === true;
        } catch (Throwable) {
            return false;
        }
    }
}
