<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model;

use MageObsidian\Storefront\Api\FeatureAvailabilityInterface;
use MageObsidian\Storefront\Api\FeatureCheckInterface;
use Throwable;

class FeatureAvailability implements FeatureAvailabilityInterface
{
    /**
     * @param array<string, mixed> $checks
     */
    public function __construct(private readonly array $checks = [])
    {
    }

    public function isAvailable(string $feature): bool
    {
        $check = $this->checks[$feature] ?? null;
        if (!$check instanceof FeatureCheckInterface) {
            return false;
        }

        try {
            return $check->isAvailable() === true;
        } catch (Throwable) {
            return false;
        }
    }
}
