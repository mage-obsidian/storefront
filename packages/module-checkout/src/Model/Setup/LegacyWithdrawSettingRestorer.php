<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Model\Setup;

use MageObsidian\Checkout\Model\Payment\Withdrawn;

class LegacyWithdrawSettingRestorer
{
    public const string LEGACY_VALUE = '0';

    public function __construct(
        private readonly StoredState $state,
        private readonly LegacyStoreDetector $detector
    ) {
    }

    public function restore(): void
    {
        if ($this->state->hasConfigPath(Withdrawn::ENABLED_PATH) || !$this->detector->isLegacyStore()) {
            return;
        }

        $this->state->saveDefaultConfig(Withdrawn::ENABLED_PATH, self::LEGACY_VALUE);
    }
}
