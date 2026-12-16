<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Setup;

class LegacyStoreDetector
{
    public const string FIRST_4_6_INSTANT = '2026-12-16 00:00:00';

    public const string THEME_ASSIGNMENT_PATH = 'design/theme/theme_id';

    public const string THEME_PATH_PREFIX = 'MageObsidian/';

    public const array CONFIG_PREFIXES = ['mage_obsidian', 'mage-obsidian', 'checkout/mage_obsidian/'];

    public function __construct(private readonly StoredState $state)
    {
    }

    public function isLegacyStore(): bool
    {
        $themes = null;
        foreach ($this->state->configRows([self::THEME_ASSIGNMENT_PATH, ...self::CONFIG_PREFIXES]) as $row) {
            if (!$this->predatesFirst46Release($row['updated_at'] ?? null)) {
                continue;
            }
            if ($row['path'] === self::THEME_ASSIGNMENT_PATH) {
                $themes ??= $this->state->frontendThemes();
                if ($this->descendsFromMageObsidianTheme($row['value'], $themes)) {
                    return true;
                }
                continue;
            }
            if ($this->isMageObsidianConfig($row['path'])) {
                return true;
            }
        }

        return false;
    }

    private function predatesFirst46Release(?string $updatedAt): bool
    {
        return $updatedAt !== null && $updatedAt !== '' && strcmp($updatedAt, self::FIRST_4_6_INSTANT) < 0;
    }

    private function isMageObsidianConfig(string $path): bool
    {
        foreach (self::CONFIG_PREFIXES as $prefix) {
            if (str_starts_with($path, $prefix)) {
                return true;
            }
        }

        return false;
    }

    private function descendsFromMageObsidianTheme(?string $themeId, array $themes): bool
    {
        if ($themeId === null || !ctype_digit($themeId)) {
            return false;
        }

        $visited = [];
        $current = (int)$themeId;
        while (isset($themes[$current]) && !isset($visited[$current])) {
            if (str_starts_with($themes[$current]['theme_path'], self::THEME_PATH_PREFIX)) {
                return true;
            }
            $visited[$current] = true;
            $current = $themes[$current]['parent_id'] ?? 0;
        }

        return false;
    }
}
