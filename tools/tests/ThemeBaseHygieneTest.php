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

final class ThemeBaseHygieneTest extends TestCase
{
    public function testThemeBaseColorTokensUseValidTailwindV4CssValues(): void
    {
        $css = (string) file_get_contents(dirname(__DIR__, 2) . '/packages/theme-base/web/css/theme.source.css');

        preg_match_all('/--color-[a-z0-9-]+\s*:\s*([^;]+);/i', $css, $matches);
        self::assertNotEmpty($matches[1]);

        foreach ($matches[1] as $value) {
            self::assertDoesNotMatchRegularExpression('/^\d+\s+\d+\s+\d+$/', trim($value));
        }
    }

    public function testNoPackageUsesUnboundGreaterOrEqualConstraintsForNonPhpDependencies(): void
    {
        $root = dirname(__DIR__, 2);
        $violations = [];

        foreach (glob($root . '/packages/*/composer.json') ?: [] as $manifestPath) {
            $manifest = json_decode((string) file_get_contents($manifestPath), true, 512, JSON_THROW_ON_ERROR);
            foreach ($manifest['require'] ?? [] as $dependency => $constraint) {
                if ($dependency === 'php') {
                    continue;
                }
                if (is_string($constraint) && str_starts_with(trim($constraint), '>=')) {
                    $violations[] = sprintf('%s requires %s %s', basename(dirname($manifestPath)), $dependency, $constraint);
                }
            }
        }

        self::assertSame([], $violations);
    }

    public function testThemeBaseHasNoRemovedScaffoldBlocks(): void
    {
        $themeBase = dirname(__DIR__, 2) . '/packages/theme-base';
        $searchLayout = (string) file_get_contents($themeBase . '/Magento_Search/layout/default.xml');

        self::assertStringNotContainsString('search.panel.content', $searchLayout);
        self::assertFileDoesNotExist($themeBase . '/Magento_Catalog/layout/default.xml');
        self::assertFileDoesNotExist($themeBase . '/Magento_Directory/layout/default.xml');
        self::assertFileDoesNotExist($themeBase . '/Magento_Store/layout/default.xml');
        self::assertFileDoesNotExist($themeBase . '/Magento_Search/templates/form.mini.phtml');
    }

    public function testThemeBaseEnablesVueRuntimeOnly(): void
    {
        $configPath = dirname(__DIR__, 2) . '/packages/theme-base/web/theme.config.js';
        $source = (string) file_get_contents($configPath);

        self::assertMatchesRegularExpression('/\bvue\s*:\s*\{[^}]*\bruntimeOnly\s*:\s*true\b/s', $source);
    }

    public function testThemeBaseAttributionListsEveryMagentoDerivedFileAndIsNotExportIgnored(): void
    {
        $root = dirname(__DIR__, 2);
        $themeBase = $root . '/packages/theme-base';

        self::assertFileExists($themeBase . '/LICENSE');
        self::assertFileExists($themeBase . '/NOTICE');
        self::assertFileExists($themeBase . '/licenses/OSL-3.0.txt');
        self::assertFileExists($themeBase . '/licenses/AFL-3.0.txt');

        $notice = (string) file_get_contents($themeBase . '/NOTICE');
        $iterator = new \RecursiveIteratorIterator(
            new \RecursiveDirectoryIterator($themeBase, \FilesystemIterator::SKIP_DOTS),
        );

        $derivedCount = 0;
        foreach ($iterator as $file) {
            if (!$file instanceof \SplFileInfo || !$file->isFile()) {
                continue;
            }
            $relative = substr($file->getPathname(), strlen($themeBase) + 1);
            if ($relative === 'NOTICE' || str_starts_with($relative, 'licenses/')) {
                continue;
            }
            $contents = (string) file_get_contents($file->getPathname());
            if (str_contains($contents, 'Copyright © Magento, Inc.')) {
                $derivedCount++;
                self::assertStringContainsString($relative, $notice);
            }
        }

        self::assertGreaterThan(0, $derivedCount);

        foreach ([$root . '/.gitattributes', $themeBase . '/.gitattributes'] as $gitattributesPath) {
            if (!is_file($gitattributesPath)) {
                continue;
            }
            $lines = preg_split('/\R/', (string) file_get_contents($gitattributesPath)) ?: [];
            foreach ($lines as $line) {
                if (!str_contains($line, 'export-ignore')) {
                    continue;
                }
                self::assertDoesNotMatchRegularExpression('/(^|\s)\/?(LICENSE|NOTICE|licenses(\/|\s|$))/', trim($line));
            }
        }
    }
}
