<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Setup\Patch\Data;

use Magento\Framework\Setup\Patch\DataPatchInterface;
use MageObsidian\Checkout\Model\Setup\LegacyWithdrawSettingRestorer;

class RestoreLegacyWithdrawSetting implements DataPatchInterface
{
    public function __construct(private readonly LegacyWithdrawSettingRestorer $restorer)
    {
    }

    public static function getDependencies(): array
    {
        return [PreserveLegacyWithdrawSetting::class];
    }

    public function getAliases(): array
    {
        return [];
    }

    public function apply(): self
    {
        $this->restorer->restore();

        return $this;
    }
}
