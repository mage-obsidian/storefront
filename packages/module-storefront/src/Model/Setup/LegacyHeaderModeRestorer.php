<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Setup;

use MageObsidian\Storefront\Model\Header\Mode;
use MageObsidian\Storefront\ViewModel\HeaderMode;

class LegacyHeaderModeRestorer
{
    public function __construct(
        private readonly StoredState $state,
        private readonly LegacyStoreDetector $detector
    ) {
    }

    public function restore(): void
    {
        if ($this->state->hasConfigPath(HeaderMode::CONFIG_PATH) || !$this->detector->isLegacyStore()) {
            return;
        }

        $this->state->saveDefaultConfig(HeaderMode::CONFIG_PATH, Mode::Islands->value);
    }
}
