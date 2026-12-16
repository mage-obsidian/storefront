<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\Setup;

use MageObsidian\Storefront\Model\Setup\StoredState;

final class InMemoryStoredState implements StoredState
{
    public const string BEFORE_4_6 = '2026-12-10 10:00:00';

    public const string AFTER_4_6 = '2027-01-20 09:00:00';

    private array $rows = [];

    private array $themes = [];

    private int $writes = 0;

    public function withConfig(string $path, ?string $value, string $updatedAt): self
    {
        $this->rows[$path] = ['path' => $path, 'value' => $value, 'updated_at' => $updatedAt];

        return $this;
    }

    public function withTheme(int $id, ?int $parentId, string $themePath): self
    {
        $this->themes[$id] = ['parent_id' => $parentId, 'theme_path' => $themePath];

        return $this;
    }

    public function valueOf(string $path): ?string
    {
        return $this->rows[$path]['value'] ?? null;
    }

    public function writes(): int
    {
        return $this->writes;
    }

    public function configRows(array $pathPrefixes): array
    {
        return array_values(array_filter(
            $this->rows,
            static fn (array $row): bool => array_reduce(
                $pathPrefixes,
                static fn (bool $matched, string $prefix): bool => $matched || str_starts_with($row['path'], $prefix),
                false
            )
        ));
    }

    public function hasConfigPath(string $path): bool
    {
        return isset($this->rows[$path]);
    }

    public function frontendThemes(): array
    {
        return $this->themes;
    }

    public function saveDefaultConfig(string $path, string $value): void
    {
        $this->writes++;
        $this->withConfig($path, $value, self::AFTER_4_6);
    }
}
