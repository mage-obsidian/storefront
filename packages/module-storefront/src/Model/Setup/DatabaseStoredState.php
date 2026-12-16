<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Setup;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\Setup\ModuleDataSetupInterface;

class DatabaseStoredState implements StoredState
{
    public function __construct(private readonly ModuleDataSetupInterface $setup)
    {
    }

    public function configRows(array $pathPrefixes): array
    {
        $connection = $this->setup->getConnection();
        $conditions = array_map(
            static fn (string $prefix): string => $connection->quoteInto('path LIKE ?', addcslashes($prefix, '_%') . '%'),
            $pathPrefixes
        );
        $select = $connection->select()
            ->from($this->setup->getTable('core_config_data'), ['path', 'value', 'updated_at'])
            ->where(implode(' OR ', $conditions));

        return array_values($connection->fetchAll($select));
    }

    public function hasConfigPath(string $path): bool
    {
        $connection = $this->setup->getConnection();
        $select = $connection->select()
            ->from($this->setup->getTable('core_config_data'), ['config_id'])
            ->where('path = ?', $path)
            ->limit(1);

        return (string)$connection->fetchOne($select) !== '';
    }

    public function frontendThemes(): array
    {
        $connection = $this->setup->getConnection();
        $select = $connection->select()
            ->from($this->setup->getTable('theme'), ['theme_id', 'parent_id', 'theme_path'])
            ->where('area = ?', 'frontend');

        $themes = [];
        foreach ($connection->fetchAll($select) as $row) {
            $themes[(int)$row['theme_id']] = [
                'parent_id' => $row['parent_id'] === null ? null : (int)$row['parent_id'],
                'theme_path' => (string)$row['theme_path'],
            ];
        }

        return $themes;
    }

    public function saveDefaultConfig(string $path, string $value): void
    {
        $this->setup->getConnection()->insertOnDuplicate(
            $this->setup->getTable('core_config_data'),
            [
                'scope' => ScopeConfigInterface::SCOPE_TYPE_DEFAULT,
                'scope_id' => 0,
                'path' => $path,
                'value' => $value,
            ],
            ['value']
        );
    }
}
