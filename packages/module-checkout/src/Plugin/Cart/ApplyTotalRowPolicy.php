<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Plugin\Cart;

use Magento\Checkout\Block\Cart\Totals;
use MageObsidian\ModernFrontend\Service\Theme\ObsidianThemeDetector;
use MageObsidian\Storefront\Model\Totals\TotalRowPolicy;

class ApplyTotalRowPolicy
{
    public function __construct(
        private readonly TotalRowPolicy $policy,
        private readonly ObsidianThemeDetector $themeDetector
    ) {
    }

    public function afterGetTotals(Totals $subject, mixed $result): mixed
    {
        if (!is_array($result) || $result === [] || !$this->themeDetector->isActive()) {
            return $result;
        }

        $entries = [];
        foreach ($result as $key => $total) {
            if (!is_object($total) || !is_callable([$total, 'getCode'])) {
                return $result;
            }
            $entries[] = [
                'code' => (string)$total->getCode(),
                'label' => (string)$total->getTitle(),
                'amount' => is_numeric($total->getValue()) ? (float)$total->getValue() : null,
                'item' => $total,
                'key' => $key,
            ];
        }

        $arranged = [];
        foreach ($this->policy->arrange($entries) as $entry) {
            if ($entry['label'] !== (string)$entry['item']->getTitle()) {
                $entry['item']->setTitle($entry['label']);
            }
            $arranged[$entry['key']] = $entry['item'];
        }

        return $arranged;
    }
}
