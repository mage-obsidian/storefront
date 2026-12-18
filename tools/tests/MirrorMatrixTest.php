<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo\Test;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class MirrorMatrixTest extends TestCase
{
    public static function workflows(): array
    {
        return [
            'split' => ['.github/workflows/split.yml'],
            'release' => ['.github/workflows/release.yml'],
        ];
    }

    #[DataProvider('workflows')]
    public function testEveryPackageHasAMirrorJob(string $workflow): void
    {
        $root = dirname(__DIR__, 2);
        $packages = array_map('basename', glob($root . '/packages/*', GLOB_ONLYDIR));
        sort($packages);

        self::assertSame($packages, $this->matrixOf(file_get_contents($root . '/' . $workflow)));
    }

    private function matrixOf(string $workflow): array
    {
        preg_match('/^\s+package:\n((?:\s+- \S+\n)+)/m', $workflow, $block);
        preg_match_all('/- (\S+)/', $block[1] ?? '', $entries);
        $names = $entries[1];
        sort($names);

        return $names;
    }
}
