<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Speculation\Source;

use Magento\Framework\Data\OptionSourceInterface;
use MageObsidian\Storefront\ViewModel\SpeculationRules;

class ListingEagerCardsOptions implements OptionSourceInterface
{
    public function toOptionArray(): array
    {
        return array_map(
            static fn(int $count): array => [
                'value' => $count,
                'label' => $count === 0 ? __('Off') : (string)$count,
            ],
            range(0, SpeculationRules::MAX_LISTING_EAGER_CARDS)
        );
    }
}
