<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\Feature;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\Module\Manager as ModuleManager;
use MageObsidian\Storefront\Model\Feature\ConfigCheck;
use PHPUnit\Framework\TestCase;

class ConfigCheckTest extends TestCase
{
    /**
     * @param array<string, bool> $modules
     * @param array<string, bool> $flags
     * @param array<int, string> $requiredModules
     * @param array<int, string> $requiredFlags
     */
    private function check(array $modules, array $flags, array $requiredModules, array $requiredFlags): ConfigCheck
    {
        $moduleManager = $this->createStub(ModuleManager::class);
        $moduleManager->method('isEnabled')->willReturnCallback(
            static fn (string $name): bool => $modules[$name] ?? false
        );
        $scopeConfig = $this->createStub(ScopeConfigInterface::class);
        $scopeConfig->method('isSetFlag')->willReturnCallback(
            static fn (string $path): bool => $flags[$path] ?? false
        );

        return new ConfigCheck($moduleManager, $scopeConfig, $requiredModules, $requiredFlags);
    }

    public function testAvailableWhenEveryModuleIsEnabledAndEveryFlagIsOn(): void
    {
        $check = $this->check(
            ['Magento_Wishlist' => true],
            ['wishlist/general/active' => true],
            ['Magento_Wishlist'],
            ['wishlist/general/active']
        );

        $this->assertTrue($check->isAvailable());
    }

    public function testClosedWhenTheModuleIsDisabled(): void
    {
        $check = $this->check(
            ['Magento_Wishlist' => false],
            ['wishlist/general/active' => true],
            ['Magento_Wishlist'],
            ['wishlist/general/active']
        );

        $this->assertFalse($check->isAvailable());
    }

    public function testClosedWhenTheFlagIsOff(): void
    {
        $check = $this->check(
            ['Magento_Review' => true],
            ['catalog/review/active' => false],
            ['Magento_Review'],
            ['catalog/review/active']
        );

        $this->assertFalse($check->isAvailable());
    }

    public function testAModuleOnlyFeatureNeedsNoFlag(): void
    {
        $this->assertTrue($this->check(['Magento_Catalog' => true], [], ['Magento_Catalog'], [])->isAvailable());
    }

    public function testEveryModuleOfAListMustBeEnabled(): void
    {
        $check = $this->check(
            ['Magento_A' => true, 'Magento_B' => false],
            [],
            ['Magento_A', 'Magento_B'],
            []
        );

        $this->assertFalse($check->isAvailable());
    }

    public function testACheckWithNothingToVerifyIsClosed(): void
    {
        $this->assertFalse($this->check([], [], [], [])->isAvailable());
    }
}
