<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Header;

enum Mode: string
{
    case Native = 'native';
    case Islands = 'islands';

    public static function fromConfig(?string $value): self
    {
        return self::tryFrom((string)$value) ?? self::Native;
    }

    public function label(): string
    {
        return match ($this) {
            self::Native => 'Native HTML',
            self::Islands => 'Vue islands (4.5 header)',
        };
    }
}
