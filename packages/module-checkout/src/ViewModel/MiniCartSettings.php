<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\ViewModel;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\Store\Model\ScopeInterface;
use MageObsidian\Checkout\Api\MiniCartFooterContributionInterface;
use Throwable;

class MiniCartSettings implements ArgumentInterface
{
    private const DISPLAY_PATH = 'checkout/sidebar/display';
    private const MAX_ITEMS_PATH = 'checkout/sidebar/max_items_display_count';

    /**
     * @param array<int|string, mixed> $footer
     */
    public function __construct(
        private readonly ScopeConfigInterface $scopeConfig,
        private readonly array $footer = []
    ) {
    }

    public function isEnabled(): bool
    {
        return $this->scopeConfig->isSetFlag(self::DISPLAY_PATH, ScopeInterface::SCOPE_STORE);
    }

    public function getMaxItems(): int
    {
        return max(1, (int)$this->scopeConfig->getValue(self::MAX_ITEMS_PATH, ScopeInterface::SCOPE_STORE));
    }

    /**
     * @return list<array{id: string, label: string, url: string}>
     */
    public function getFooterItems(): array
    {
        $candidates = [];
        foreach ($this->footer as $key => $contribution) {
            foreach ($this->definitions($key, $contribution) as $position => $definition) {
                $candidates[] = $this->normalise((string)$position, $definition);
            }
        }

        $items = [];
        foreach (array_filter($candidates) as $candidate) {
            $items[$candidate['id']] ??= $candidate;
        }
        $items = array_values($items);
        usort($items, static fn (array $a, array $b): int => $a['sortOrder'] <=> $b['sortOrder']);

        return array_map(
            static fn (array $item): array => ['id' => $item['id'], 'label' => $item['label'], 'url' => $item['url']],
            $items
        );
    }

    /**
     * @return array<int|string, mixed>
     */
    private function definitions(int|string $key, mixed $contribution): array
    {
        if ($contribution instanceof MiniCartFooterContributionInterface) {
            try {
                return $contribution->getFooterItems();
            } catch (Throwable) {
                return [];
            }
        }

        return is_array($contribution) ? [$key => $contribution] : [];
    }

    /**
     * @return array{id: string, label: string, url: string, sortOrder: int}|null
     */
    private function normalise(string $fallbackId, mixed $definition): ?array
    {
        if (!is_array($definition)) {
            return null;
        }
        $label = trim((string)($definition['label'] ?? ''));
        if ($label === '') {
            return null;
        }
        $id = trim((string)($definition['id'] ?? ''));

        return [
            'id' => $id !== '' ? $id : $fallbackId,
            'label' => $label,
            'url' => $this->safeUrl((string)($definition['url'] ?? '')),
            'sortOrder' => (int)($definition['sortOrder'] ?? 0),
        ];
    }

    private function safeUrl(string $url): string
    {
        $url = trim($url);
        $local = str_starts_with($url, '/') && !str_starts_with($url, '//');

        return $local || preg_match('#^https?://#i', $url) === 1 ? $url : '';
    }
}
