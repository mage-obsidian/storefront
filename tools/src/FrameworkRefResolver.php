<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo;

final class FrameworkRefResolver
{
    public static function resolve(
        string $explicitRef,
        string $currentBranch,
        string $constraint,
        array $remoteHeads,
        array $remoteTags,
        string $baseBranch = '',
    ): string {
        $explicit = trim($explicitRef);
        if ($explicit !== '') {
            return $explicit;
        }

        $branch = trim($currentBranch);
        $base = trim($baseBranch);

        if ($base === 'release/4.5' || $branch === 'release/4.5') {
            return 'release/4.5';
        }

        if ($branch !== '' && $branch !== 'master' && in_array($branch, $remoteHeads, true)) {
            return $branch;
        }

        if ($base !== '' && $base !== 'master' && (in_array($base, $remoteHeads, true) || str_starts_with($base, 'release/'))) {
            return $base;
        }

        if ($branch !== '' && str_starts_with($branch, 'release/')) {
            return $branch;
        }

        if (preg_match('/(\d+)\.(\d+)/', $constraint, $match) === 1) {
            $line = sprintf('%s.%s', $match[1], $match[2]);
            $releaseBranch = 'release/' . $line;
            if (in_array($releaseBranch, $remoteHeads, true)) {
                return $releaseBranch;
            }
            if (in_array($line, $remoteHeads, true)) {
                return $line;
            }

            $matchingTags = array_values(array_filter(
                $remoteTags,
                static fn (string $tag): bool => preg_match('/^' . preg_quote($line, '/') . '\.\d+$/', $tag) === 1,
            ));
            if ($matchingTags !== []) {
                usort($matchingTags, static fn (string $a, string $b): int => version_compare($b, $a));

                return $matchingTags[0];
            }
        }

        return 'master';
    }

    public static function readConstraint(string $root): string
    {
        $manifest = $root . '/packages/module-storefront/composer.json';
        if (!is_file($manifest)) {
            return '';
        }
        $data = json_decode((string) file_get_contents($manifest), true, 512, JSON_THROW_ON_ERROR);

        return (string) ($data['require']['mage-obsidian/module-modern-frontend'] ?? '');
    }

    public static function parseLsRemote(string $output): array
    {
        $heads = [];
        $tags = [];

        foreach (preg_split('/\R/', trim($output)) ?: [] as $line) {
            $parts = preg_split('/\s+/', trim($line));
            if (!is_array($parts) || count($parts) < 2) {
                continue;
            }
            $ref = $parts[1];
            if (str_ends_with($ref, '^{}')) {
                continue;
            }
            if (str_starts_with($ref, 'refs/heads/')) {
                $heads[] = substr($ref, strlen('refs/heads/'));
            } elseif (str_starts_with($ref, 'refs/tags/')) {
                $tags[] = substr($ref, strlen('refs/tags/'));
            }
        }

        return ['heads' => $heads, 'tags' => $tags];
    }
}
