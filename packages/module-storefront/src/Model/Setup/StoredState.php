<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Setup;

interface StoredState
{
    public function configRows(array $pathPrefixes): array;

    public function hasConfigPath(string $path): bool;

    public function frontendThemes(): array;

    public function saveDefaultConfig(string $path, string $value): void;
}
