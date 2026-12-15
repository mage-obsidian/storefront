<?php
/**
 * This file is part of the MageObsidian - Customer project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace Magento\LoginAsCustomerAssistance\Api {
    if (!interface_exists(IsAssistanceEnabledInterface::class)) {
        interface IsAssistanceEnabledInterface
        {
            public const DENIED = 1;
            public const ALLOWED = 2;

            public function execute(int $customerId): bool;
        }
    }

    if (!interface_exists(ConfigInterface::class)) {
        interface ConfigInterface
        {
            public function getShoppingAssistanceCheckboxTitle(): string;

            public function getShoppingAssistanceCheckboxTooltip(): string;
        }
    }
}
