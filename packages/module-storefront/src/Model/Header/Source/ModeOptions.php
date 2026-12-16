<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Header\Source;

use Magento\Framework\Data\OptionSourceInterface;
use MageObsidian\Storefront\Model\Header\Mode;

class ModeOptions implements OptionSourceInterface
{
    public function toOptionArray(): array
    {
        return array_map(
            static fn(Mode $mode): array => ['value' => $mode->value, 'label' => __($mode->label())],
            Mode::cases()
        );
    }
}
