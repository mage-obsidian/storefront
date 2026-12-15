<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Setup\Patch\Data;

use Magento\Framework\DB\Adapter\AdapterInterface;
use Magento\Framework\DB\Select;
use Magento\Framework\Module\ModuleResource;
use Magento\Framework\Setup\ModuleDataSetupInterface;
use MageObsidian\Checkout\Model\Payment\Withdrawn;
use MageObsidian\Checkout\Setup\Patch\Data\PreserveLegacyWithdrawSetting;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;
use SimpleXMLElement;

class PreserveLegacyWithdrawSettingTest extends TestCase
{
    private function setupOver(AdapterInterface $connection): ModuleDataSetupInterface
    {
        $setup = $this->createMock(ModuleDataSetupInterface::class);
        $setup->method('getConnection')->willReturn($connection);
        $setup->method('getTable')->willReturnArgument(0);

        return $setup;
    }

    private function connectionHolding(mixed $existingRow): AdapterInterface&MockObject
    {
        $select = $this->createMock(Select::class);
        $select->method('from')->willReturnSelf();
        $select->method('where')->willReturnSelf();
        $select->method('limit')->willReturnSelf();

        $connection = $this->createMock(AdapterInterface::class);
        $connection->method('select')->willReturn($select);
        $connection->method('fetchOne')->willReturn($existingRow);

        return $connection;
    }

    private function resourceAt(string|false $dataVersion): ModuleResource
    {
        $resource = $this->createMock(ModuleResource::class);
        $resource->method('getDataVersion')->with(PreserveLegacyWithdrawSetting::MODULE)->willReturn($dataVersion);

        return $resource;
    }

    public function testAnExistingStoreWithoutAnExplicitValueKeepsTheOldBehaviour(): void
    {
        $connection = $this->connectionHolding(false);
        $connection->expects($this->once())
            ->method('insertOnDuplicate')
            ->with(
                'core_config_data',
                [
                    'scope' => 'default',
                    'scope_id' => 0,
                    'path' => Withdrawn::ENABLED_PATH,
                    'value' => '0',
                ],
                ['value']
            );

        (new PreserveLegacyWithdrawSetting($this->setupOver($connection), $this->resourceAt('4.4.0')))->apply();
    }

    public function testAFreshInstallationTakesTheNewDefault(): void
    {
        $connection = $this->connectionHolding(false);
        $connection->expects($this->never())->method('insertOnDuplicate');

        (new PreserveLegacyWithdrawSetting($this->setupOver($connection), $this->resourceAt(false)))->apply();
    }

    public function testAnExplicitValueIsNeverOverwritten(): void
    {
        $connection = $this->connectionHolding('17');
        $connection->expects($this->never())->method('insertOnDuplicate');

        (new PreserveLegacyWithdrawSetting($this->setupOver($connection), $this->resourceAt('4.4.0')))->apply();
    }

    public function testThePatchHasNoDependenciesNorAliases(): void
    {
        $patch = new PreserveLegacyWithdrawSetting(
            $this->setupOver($this->connectionHolding(false)),
            $this->resourceAt(false)
        );

        $this->assertSame([], PreserveLegacyWithdrawSetting::getDependencies());
        $this->assertSame([], $patch->getAliases());
    }

    public function testTheShippedDefaultWithdrawsIncompletableMethods(): void
    {
        $xml = new SimpleXMLElement((string)file_get_contents(__DIR__ . '/../../../../../etc/config.xml'));

        $this->assertSame('1', (string)$xml->default->checkout->mage_obsidian->withdraw_incompletable_methods);
    }
}
