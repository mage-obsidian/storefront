<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Setup\Patch\Data;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\Module\ModuleResource;
use Magento\Framework\Setup\ModuleDataSetupInterface;
use Magento\Framework\Setup\Patch\DataPatchInterface;
use MageObsidian\Checkout\Model\Payment\Withdrawn;

class PreserveLegacyWithdrawSetting implements DataPatchInterface
{
    public const string MODULE = 'MageObsidian_Checkout';

    public function __construct(
        private readonly ModuleDataSetupInterface $setup,
        private readonly ModuleResource $moduleResource
    ) {
    }

    public static function getDependencies(): array
    {
        return [];
    }

    public function getAliases(): array
    {
        return [];
    }

    public function apply(): self
    {
        if (!$this->isExistingInstallation() || $this->hasExplicitValue()) {
            return $this;
        }

        $this->setup->getConnection()->insertOnDuplicate(
            $this->setup->getTable('core_config_data'),
            [
                'scope' => ScopeConfigInterface::SCOPE_TYPE_DEFAULT,
                'scope_id' => 0,
                'path' => Withdrawn::ENABLED_PATH,
                'value' => '0',
            ],
            ['value']
        );

        return $this;
    }

    private function isExistingInstallation(): bool
    {
        $version = $this->moduleResource->getDataVersion(self::MODULE);

        return $version !== false && $version !== null && (string)$version !== '';
    }

    private function hasExplicitValue(): bool
    {
        $connection = $this->setup->getConnection();
        $select = $connection->select()
            ->from($this->setup->getTable('core_config_data'), ['config_id'])
            ->where('path = ?', Withdrawn::ENABLED_PATH)
            ->limit(1);

        return $connection->fetchOne($select) !== false;
    }
}
