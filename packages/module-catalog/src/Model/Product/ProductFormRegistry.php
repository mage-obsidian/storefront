<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Model\Product;

class ProductFormRegistry
{
    public const string FALLBACK_TYPE = 'simple';

    public function __construct(
        private readonly array $templates = [],
        private readonly string $fallbackType = self::FALLBACK_TYPE
    ) {
    }

    public function has(string $typeId): bool
    {
        return ($this->templates[$typeId] ?? '') !== '';
    }

    public function getTemplate(string $typeId): string
    {
        $template = $this->templates[$typeId] ?? '';
        if ($template !== '') {
            return $template;
        }

        return $this->templates[$this->fallbackType] ?? '';
    }

    public function getTypeIds(): array
    {
        return array_keys(array_filter($this->templates));
    }
}
