<?php
/**
 * This file is part of the MageObsidian - InventoryCatalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\InventoryCatalog\Test\Unit\Architecture;

use PHPUnit\Framework\TestCase;

class IsolationTest extends TestCase
{
    private function root(): string
    {
        return dirname(__DIR__, 4);
    }

    private function sources(): array
    {
        $files = [];
        $iterator = new \RecursiveIteratorIterator(
            new \RecursiveDirectoryIterator($this->root() . '/src', \FilesystemIterator::SKIP_DOTS)
        );
        foreach ($iterator as $file) {
            if ($file->isFile() && !str_contains($file->getPathname(), '/Test/')) {
                $files[] = $file->getPathname();
            }
        }

        return $files;
    }

    public function testTheAdapterNeverTouchesTheStockVisualizerPackage(): void
    {
        $offenders = [];
        foreach ($this->sources() as $path) {
            if (preg_match('~StockVisualizer|stock-visualizer|stock_visualizer~i', (string)file_get_contents($path)) === 1) {
                $offenders[] = $path;
            }
        }

        $this->assertNotEmpty($this->sources());
        $this->assertSame([], $offenders);
    }

    public function testTheModuleLoadsAfterTheCatalogAndTheSalesApi(): void
    {
        $module = simplexml_load_file($this->root() . '/src/etc/module.xml');
        $sequence = array_map(
            static fn (\SimpleXMLElement $node): string => (string)$node['name'],
            iterator_to_array($module->module->sequence->module, false)
        );

        $this->assertSame(['MageObsidian_Catalog', 'Magento_InventorySalesApi'], $sequence);
    }

    public function testTheOnlyWiringIsOnePreferenceOnTheNeutralSeam(): void
    {
        $di = simplexml_load_file($this->root() . '/src/etc/di.xml');

        $this->assertCount(1, $di->preference);
        $this->assertSame(
            'MageObsidian\Catalog\Api\ProductStockMessageProviderInterface',
            (string)$di->preference['for']
        );
        $this->assertCount(0, $di->xpath('//plugin'));
    }

    public function testTheCatalogPackageOnlySuggestsTheAdapter(): void
    {
        $catalog = json_decode(
            (string)file_get_contents($this->root() . '/../module-catalog/composer.json'),
            true,
            512,
            JSON_THROW_ON_ERROR
        );

        $this->assertArrayHasKey('mage-obsidian/module-inventory-catalog', $catalog['suggest']);
        $this->assertArrayNotHasKey('mage-obsidian/module-inventory-catalog', $catalog['require']);
    }
}
