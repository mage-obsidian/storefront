<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo\Test;

use MageObsidian\Monorepo\ReleaseGuard;
use PHPUnit\Framework\TestCase;

final class ReleaseGuardTest extends TestCase
{
    private string $root;

    protected function setUp(): void
    {
        $this->root = dirname(__DIR__, 2) . '/.claude-tmp/release-guard-' . bin2hex(random_bytes(4));
        mkdir($this->root . '/packages', 0777, true);
    }

    protected function tearDown(): void
    {
        exec('rm -rf ' . escapeshellarg($this->root));
    }

    public function testAConsistentTreePasses(): void
    {
        $this->composer('core', 'mage-obsidian/core', ['php' => '>=8.3']);
        $this->composer('cli', 'mage-obsidian/cli', ['mage-obsidian/core' => '^4.1']);
        $this->npm('engine', '4.1.0', null);
        $this->npm('harness', '0.1.0', true);

        self::assertSame([], ReleaseGuard::violations($this->root, '4.1.0'));
    }

    public function testAnInternalDependencyLeftOnTheOldMinorIsReported(): void
    {
        $this->composer('core', 'mage-obsidian/core', []);
        $this->composer('cli', 'mage-obsidian/cli', ['mage-obsidian/core' => '^4.0']);

        self::assertSame(
            ['cli requires mage-obsidian/core ^4.0, expected ^4.1'],
            ReleaseGuard::violations($this->root, '4.1.0'),
        );
    }

    public function testADependencyOnAnotherTrainIsNotChecked(): void
    {
        $this->composer('catalog', 'mage-obsidian/module-catalog', ['mage-obsidian/module-modern-frontend' => '^4.0']);

        self::assertSame([], ReleaseGuard::violations($this->root, '4.3.0'));
    }

    public function testAPublishedNpmPackageOnAnotherVersionIsReported(): void
    {
        $this->npm('engine', '4.0.0', null);

        self::assertSame(
            ['engine is at version 4.0.0, expected 4.1.0'],
            ReleaseGuard::violations($this->root, '4.1.0'),
        );
    }

    public function testABranchAliasOnAnotherMajorIsReported(): void
    {
        $this->composer('core', 'mage-obsidian/core', [], '3.x-dev');

        self::assertSame(
            ['core aliases dev-master to 3.x-dev, expected 4.x-dev'],
            ReleaseGuard::violations($this->root, '4.0.0'),
        );
    }

    public function testATagThatIsNotPlainSemverIsRejected(): void
    {
        self::assertSame(['"v4.1.0" is not a X.Y.Z version'], ReleaseGuard::violations($this->root, 'v4.1.0'));
    }

    public function testThemeBaseCompleteDistributableArchivePasses(): void
    {
        $this->composer('theme-base', 'mage-obsidian/theme-base', []);
        $this->writeText('theme-base/LICENSE', 'MIT License');
        $this->writeText('theme-base/NOTICE', 'Third-party OSL-3.0 / AFL-3.0 attribution');
        $this->writeText('theme-base/licenses/OSL-3.0.txt', 'Open Software License v. 3.0');
        $this->writeText('theme-base/licenses/AFL-3.0.txt', 'Academic Free License v. 3.0');

        self::assertSame([], ReleaseGuard::violations($this->root, '4.5.0'));
    }

    public function testThemeBaseArchiveMissingNoticeAndLicenseIsReported(): void
    {
        $this->composer('theme-base', 'mage-obsidian/theme-base', []);
        $this->writeText('theme-base/licenses/OSL-3.0.txt', 'Open Software License v. 3.0');
        $this->writeText('theme-base/licenses/AFL-3.0.txt', 'Academic Free License v. 3.0');

        self::assertSame(
            [
                'theme-base distributable archive is missing LICENSE',
                'theme-base distributable archive is missing NOTICE',
            ],
            ReleaseGuard::violations($this->root, '4.5.0'),
        );
    }

    public function testThemeBaseArchiveMissingLicenseTextsIsReported(): void
    {
        $this->composer('theme-base', 'mage-obsidian/theme-base', []);
        $this->writeText('theme-base/LICENSE', 'MIT License');
        $this->writeText('theme-base/NOTICE', 'Third-party OSL-3.0 / AFL-3.0 attribution');

        self::assertSame(
            [
                'theme-base distributable archive is missing licenses/OSL-3.0.txt',
                'theme-base distributable archive is missing licenses/AFL-3.0.txt',
            ],
            ReleaseGuard::violations($this->root, '4.5.0'),
        );
    }

    public function testScratchDirectoryUnderTmpIsRejected(): void
    {
        $this->composer('theme-base', 'mage-obsidian/theme-base', []);

        self::assertSame(
            ['scratch directory for release-guard archive must not be under /tmp'],
            ReleaseGuard::themeBaseArchiveViolations($this->root, '/tmp/forbidden'),
        );
    }

    public function testRepositoryThemeBaseArchiveContainsAttributionFiles(): void
    {
        $repoRoot = dirname(__DIR__, 2);

        self::assertSame([], ReleaseGuard::themeBaseArchiveViolations($repoRoot));
    }

    private function composer(string $directory, string $name, array $require, string $alias = '4.x-dev'): void
    {
        $manifest = [
            'name' => $name,
            'description' => 'Fixture package',
            'license' => 'MIT',
            'extra' => ['branch-alias' => ['dev-master' => $alias]],
        ];
        if ($require !== []) {
            $manifest['require'] = $require;
        }
        $this->write($directory . '/composer.json', $manifest);
    }

    private function npm(string $directory, string $version, ?bool $private): void
    {
        $this->write($directory . '/package.json', ['name' => $directory, 'version' => $version, 'private' => $private]);
    }

    private function write(string $relative, array $content): void
    {
        $this->writeText($relative, (string) json_encode($content, JSON_PRETTY_PRINT));
    }

    private function writeText(string $relative, string $content): void
    {
        $file = $this->root . '/packages/' . $relative;
        if (!is_dir(dirname($file))) {
            mkdir(dirname($file), 0777, true);
        }
        file_put_contents($file, $content);
    }
}
