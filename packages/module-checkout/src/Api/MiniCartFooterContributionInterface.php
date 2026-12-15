<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Api;

interface MiniCartFooterContributionInterface
{
    /**
     * @return array<int|string, array<string, mixed>>
     */
    public function getFooterItems(): array;
}
