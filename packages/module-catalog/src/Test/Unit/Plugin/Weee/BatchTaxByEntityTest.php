<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Test\Unit\Plugin\Weee;

use Magento\Framework\App\ResourceConnection;
use Magento\Weee\Model\ResourceModel\Tax;
use MageObsidian\Catalog\Model\Weee\TaxBatch;
use MageObsidian\Catalog\Plugin\Weee\BatchTaxByEntity;
use PHPUnit\Framework\TestCase;

class BatchTaxByEntityTest extends TestCase
{
    private Tax $subject;

    private BatchTaxByEntity $plugin;

    protected function setUp(): void
    {
        if (!class_exists(Tax::class)) {
            $this->markTestSkipped('Magento Weee is not available in this runtime.');
        }
        $this->subject = $this->createMock(Tax::class);
        $this->plugin = new BatchTaxByEntity(new TaxBatch($this->createMock(ResourceConnection::class)));
    }

    public function testAsksThePlatformOnceForAProductWithoutFixedTax(): void
    {
        $calls = 0;
        $proceed = static function () use (&$calls): array {
            $calls++;

            return [];
        };

        for ($i = 0; $i < 5; $i++) {
            $this->assertSame([], $this->plugin->aroundFetchWeeeTaxCalculationsByEntity($this->subject, $proceed, 'US', '0', 1, 1, 68));
        }

        $this->assertSame(1, $calls);
    }

    public function testKeepsTheRowsThePlatformReturned(): void
    {
        $rows = [['attribute_code' => 'fpt', 'weee_value' => '5.0000']];
        $calls = 0;
        $proceed = static function () use (&$calls, $rows): array {
            $calls++;

            return $rows;
        };

        $this->assertSame($rows, $this->plugin->aroundFetchWeeeTaxCalculationsByEntity($this->subject, $proceed, 'US', '0', 1, 1, 68));
        $this->assertSame($rows, $this->plugin->aroundFetchWeeeTaxCalculationsByEntity($this->subject, $proceed, 'US', '0', 1, 1, 68));
        $this->assertSame(1, $calls);
    }

    public function testAsksThePlatformAgainForAnotherProductOrDestination(): void
    {
        $calls = 0;
        $proceed = static function () use (&$calls): array {
            $calls++;

            return [];
        };

        $this->plugin->aroundFetchWeeeTaxCalculationsByEntity($this->subject, $proceed, 'US', '0', 1, 1, 68);
        $this->plugin->aroundFetchWeeeTaxCalculationsByEntity($this->subject, $proceed, 'US', '0', 1, 1, 69);
        $this->plugin->aroundFetchWeeeTaxCalculationsByEntity($this->subject, $proceed, 'DE', '0', 1, 1, 68);

        $this->assertSame(3, $calls);
    }
}
