<?php
/**
 * This file is part of the MageObsidian - InventoryCatalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\InventoryCatalog\Test\Unit\Model;

use Magento\Catalog\Api\Data\ProductInterface;
use Magento\Framework\Module\Manager as ModuleManager;
use MageObsidian\Catalog\Api\ProductStockMessageProviderInterface;
use MageObsidian\InventoryCatalog\Model\ConditionalProductStockMessageProvider;
use PHPUnit\Framework\TestCase;

class ConditionalProductStockMessageProviderTest extends TestCase
{
    private function moduleManager(bool $msiEnabled): ModuleManager
    {
        $manager = $this->createMock(ModuleManager::class);
        $manager->method('isEnabled')->with('Magento_InventorySalesApi')->willReturn($msiEnabled);

        return $manager;
    }

    private function provider(array $return): ProductStockMessageProviderInterface
    {
        $provider = $this->createMock(ProductStockMessageProviderInterface::class);
        $provider->method('getAvailability')->willReturn($return);
        $provider->method('getVariantThresholds')->willReturn([1 => $return]);
        $provider->method('getCacheIdentities')->willReturn(['tag']);

        return $provider;
    }

    public function testMsiEnabledDelegatesToTheMsiProviderOnly(): void
    {
        $msi = $this->provider(['inStock' => true, 'left' => 2]);
        $legacy = $this->createMock(ProductStockMessageProviderInterface::class);
        $legacy->expects($this->never())->method('getAvailability');
        $legacy->expects($this->never())->method('getVariantThresholds');
        $legacy->expects($this->never())->method('getCacheIdentities');
        $subject = new ConditionalProductStockMessageProvider($this->moduleManager(true), $msi, $legacy);
        $product = $this->createStub(ProductInterface::class);

        $this->assertSame(['inStock' => true, 'left' => 2], $subject->getAvailability($product));
        $this->assertSame([1 => ['inStock' => true, 'left' => 2]], $subject->getVariantThresholds($product));
        $this->assertSame(['tag'], $subject->getCacheIdentities($product));
    }

    public function testMsiDisabledDelegatesToTheLegacyProviderAndNeverTouchesMsi(): void
    {
        $msi = $this->createMock(ProductStockMessageProviderInterface::class);
        $msi->expects($this->never())->method('getAvailability');
        $msi->expects($this->never())->method('getVariantThresholds');
        $msi->expects($this->never())->method('getCacheIdentities');
        $legacy = $this->provider(['inStock' => false, 'left' => null]);
        $subject = new ConditionalProductStockMessageProvider($this->moduleManager(false), $msi, $legacy);
        $product = $this->createStub(ProductInterface::class);

        $this->assertSame(['inStock' => false, 'left' => null], $subject->getAvailability($product));
        $this->assertSame([1 => ['inStock' => false, 'left' => null]], $subject->getVariantThresholds($product));
        $this->assertSame(['tag'], $subject->getCacheIdentities($product));
    }
}
