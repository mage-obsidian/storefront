<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo\Test;

use PHPUnit\Framework\TestCase;

final class DependabotCoverageTest extends TestCase
{
    public function testEveryNpmProjectIsWatchedByDependabot(): void
    {
        $root = dirname(__DIR__, 2);
        $projects = array_map(
            static fn (string $manifest): string => '/' . substr(dirname($manifest), strlen($root) + 1),
            [...glob($root . '/packages/*/package.json'), ...glob($root . '/tools/*/package.json')]
        );
        sort($projects);

        self::assertSame($projects, $this->directoriesOf('npm'));
    }

    public function testEveryEcosystemGroupsItsUpdatesIntoOnePullRequestPerKind(): void
    {
        $config = (string)file_get_contents(dirname(__DIR__, 2) . '/.github/dependabot.yml');

        foreach (preg_split('/^  - /m', $config, -1, PREG_SPLIT_NO_EMPTY) as $entry) {
            if (!str_contains($entry, 'package-ecosystem:')) {
                continue;
            }
            self::assertStringContainsString("    groups:\n", $entry);
        }
    }

    private function directoriesOf(string $ecosystem): array
    {
        $config = (string)file_get_contents(dirname(__DIR__, 2) . '/.github/dependabot.yml');
        preg_match(
            '/package-ecosystem: ' . preg_quote($ecosystem, '/') . '\n    directories:\n((?:      - \S+\n)+)/',
            $config,
            $match
        );
        preg_match_all('/      - (\S+)/', $match[1] ?? '', $directories);
        $found = $directories[1];
        sort($found);

        return $found;
    }
}
