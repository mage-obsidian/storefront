<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\Setup;

use Magento\Framework\DB\Adapter\AdapterInterface;
use Magento\Framework\DB\Select;
use Magento\Framework\Setup\ModuleDataSetupInterface;
use MageObsidian\Storefront\Model\Setup\DatabaseStoredState;
use PHPUnit\Framework\Attributes\AllowMockObjectsWithoutExpectations;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

#[AllowMockObjectsWithoutExpectations]
class DatabaseStoredStateTest extends TestCase
{
    private AdapterInterface&MockObject $connection;

    private Select&MockObject $select;

    protected function setUp(): void
    {
        $this->select = $this->createMock(Select::class);
        $this->select->method('from')->willReturnSelf();
        $this->select->method('where')->willReturnSelf();
        $this->select->method('limit')->willReturnSelf();

        $this->connection = $this->createMock(AdapterInterface::class);
        $this->connection->method('select')->willReturn($this->select);
        $this->connection->method('quoteInto')->willReturnCallback(
            static fn (string $text, string $value): string => str_replace('?', "'" . $value . "'", $text)
        );
    }

    private function state(): DatabaseStoredState
    {
        $setup = $this->createMock(ModuleDataSetupInterface::class);
        $setup->method('getConnection')->willReturn($this->connection);
        $setup->method('getTable')->willReturnArgument(0);

        return new DatabaseStoredState($setup);
    }

    public function testConfigRowsSelectsEveryPrefixWithEscapedWildcards(): void
    {
        $rows = [['path' => 'mage_obsidian/a', 'value' => '1', 'updated_at' => '2026-12-01 10:00:00']];
        $this->select->expects($this->once())
            ->method('where')
            ->with("path LIKE 'design/theme/theme\_id%' OR path LIKE 'mage\_obsidian%'");
        $this->connection->method('fetchAll')->willReturn($rows);

        $this->assertSame($rows, $this->state()->configRows(['design/theme/theme_id', 'mage_obsidian']));
    }

    public function testHasConfigPathReportsAStoredRow(): void
    {
        $this->connection->method('fetchOne')->willReturn('17');

        $this->assertTrue($this->state()->hasConfigPath('mage_obsidian/storefront/header_mode'));
    }

    public function testHasConfigPathReportsAMissingRow(): void
    {
        $this->connection->method('fetchOne')->willReturn(false);

        $this->assertFalse($this->state()->hasConfigPath('mage_obsidian/storefront/header_mode'));
    }

    public function testFrontendThemesAreIndexedByIdWithTheirParents(): void
    {
        $this->connection->method('fetchAll')->willReturn([
            ['theme_id' => '3', 'parent_id' => null, 'theme_path' => 'MageObsidian/theme-base'],
            ['theme_id' => '4', 'parent_id' => '3', 'theme_path' => 'Agency/storefront'],
        ]);

        $this->assertSame(
            [
                3 => ['parent_id' => null, 'theme_path' => 'MageObsidian/theme-base'],
                4 => ['parent_id' => 3, 'theme_path' => 'Agency/storefront'],
            ],
            $this->state()->frontendThemes()
        );
    }

    public function testSavingWritesTheDefaultScopeRow(): void
    {
        $this->connection->expects($this->once())
            ->method('insertOnDuplicate')
            ->with(
                'core_config_data',
                ['scope' => 'default', 'scope_id' => 0, 'path' => 'a/b/c', 'value' => '0'],
                ['value']
            );

        $this->state()->saveDefaultConfig('a/b/c', '0');
    }
}
