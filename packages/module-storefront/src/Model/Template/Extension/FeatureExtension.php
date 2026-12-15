<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Template\Extension;

use MageObsidian\Storefront\Api\FeatureAvailabilityInterface;
use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

class FeatureExtension extends AbstractExtension
{
    public function __construct(private readonly FeatureAvailabilityInterface $features)
    {
    }

    public function getFunctions(): array
    {
        return [
            new TwigFunction('feature', fn (string $name): bool => $this->features->isAvailable($name)),
        ];
    }
}
