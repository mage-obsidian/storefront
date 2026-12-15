<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Test\Unit\Architecture;

use FilesystemIterator;
use PHPUnit\Framework\TestCase;
use RecursiveCallbackFilterIterator;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;

class NoInventoryReferencesTest extends TestCase
{
    private const string PATTERN = '~Magento[_\\\\/]+Inventory|magento/(?:module-)?inventory~i';

    private const array SKIPPED_DIRECTORIES = ['node_modules', 'vendor', '.phpunit.cache', '.git'];

    private function packageRoot(): string
    {
        return dirname(__DIR__, 4);
    }

    private function files(): array
    {
        $filter = static fn (SplFileInfo $file): bool => !in_array($file->getFilename(), self::SKIPPED_DIRECTORIES, true);
        $iterator = new RecursiveIteratorIterator(new RecursiveCallbackFilterIterator(
            new RecursiveDirectoryIterator($this->packageRoot(), FilesystemIterator::SKIP_DOTS),
            static fn (SplFileInfo $file): bool => $filter($file)
        ));

        $files = [];
        foreach ($iterator as $file) {
            if ($file->isFile()) {
                $files[] = $file->getPathname();
            }
        }

        return $files;
    }

    public function testThePackageIsScannedAndNotEmpty(): void
    {
        $files = $this->files();

        $this->assertNotEmpty($files);
        $this->assertContains($this->packageRoot() . '/composer.json', $files);
    }

    public function testNoFileInThePackageReferencesTheMultiSourceInventoryModules(): void
    {
        $offenders = [];
        foreach ($this->files() as $path) {
            $contents = (string)file_get_contents($path);
            if (preg_match(self::PATTERN, $contents, $match) === 1) {
                $offenders[] = substr($path, strlen($this->packageRoot()) + 1) . ' => ' . $match[0];
            }
        }

        $this->assertSame([], $offenders);
    }

    public function testTheManifestNeitherRequiresNorSuggestsTheMultiSourceInventoryModules(): void
    {
        $manifest = json_decode(
            (string)file_get_contents($this->packageRoot() . '/composer.json'),
            true,
            512,
            JSON_THROW_ON_ERROR
        );

        $declared = array_merge(
            array_keys($manifest['require'] ?? []),
            array_keys($manifest['require-dev'] ?? []),
            array_keys($manifest['suggest'] ?? []),
            array_keys($manifest['replace'] ?? [])
        );

        foreach ($declared as $package) {
            $this->assertDoesNotMatchRegularExpression('~^magento/(?:module-)?inventory~i', $package);
        }
    }

    public function testThePatternCatchesWhatItIsMeantToCatch(): void
    {
        $needle = 'Magento' . '_' . 'Inventory' . 'SalesApi';
        $namespaced = 'use Magento' . '\\' . 'Inventory' . 'SalesApi\\Api\\Foo;';
        $package = '"magento/' . 'module-inventory' . '-sales-api": "*"';

        $this->assertSame(1, preg_match(self::PATTERN, $needle));
        $this->assertSame(1, preg_match(self::PATTERN, $namespaced));
        $this->assertSame(1, preg_match(self::PATTERN, $package));
        $this->assertSame(0, preg_match(self::PATTERN, 'Magento\\CatalogInventory\\Api\\StockRegistryInterface'));
        $this->assertSame(0, preg_match(self::PATTERN, 'Magento_CatalogInventory'));
    }
}
