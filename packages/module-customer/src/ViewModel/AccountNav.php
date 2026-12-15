<?php
/**
 * This file is part of the MageObsidian - Customer project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Customer\ViewModel;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\App\Request\Http;
use Magento\Framework\Phrase;
use Magento\Framework\UrlInterface;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\Store\Model\ScopeInterface;
use MageObsidian\Customer\Api\AccountLinkConditionInterface;
use MageObsidian\Customer\Api\AccountNavCounterInterface;
use MageObsidian\Storefront\Api\FeatureAvailabilityInterface;
use Throwable;

/**
 * Account sidebar links, injected via di.xml so domain modules (reviews, wishlist)
 * can contribute an entry without this module knowing about them — the engine
 * suppresses Magento's native Account\Navigation, their usual layout channel.
 */
class AccountNav implements ArgumentInterface
{
    /**
     * @param UrlInterface $url
     * @param Http $request
     * @param ScopeConfigInterface $scopeConfig
     * @param array $links Account-nav link defs keyed by id
     *                     (route/match/label/sortOrder/icon/counter/config/ifconfig/feature/condition)
     * @param FeatureAvailabilityInterface|null $features
     */
    public function __construct(
        private readonly UrlInterface $url,
        private readonly Http $request,
        private readonly ScopeConfigInterface $scopeConfig,
        private readonly array $links = [],
        private readonly ?FeatureAvailabilityInterface $features = null
    ) {
    }

    /**
     * The sidebar links, sorted and each flagged active for the current page.
     *
     * @return array<int, array<string, mixed>>
     */
    public function getLinks(): array
    {
        $current = (string)$this->request->getFullActionName();

        $items = [];
        foreach ($this->links as $id => $link) {
            if (empty($link['route']) || !$this->isAvailable($link)) {
                continue;
            }
            $items[] = [
                'id' => (string)$id,
                'url' => $this->url->getUrl($link['route']),
                'active' => str_starts_with($current, (string)($link['match'] ?? '')),
                'label' => $this->translate($link['label'] ?? $id),
                'icon' => (string)($link['icon'] ?? ''),
                'count' => $this->countOf($link['counter'] ?? null),
                'sortOrder' => (int)($link['sortOrder'] ?? 0),
            ];
        }
        usort($items, static fn (array $a, array $b): int => $a['sortOrder'] <=> $b['sortOrder']);

        return array_map(
            static fn (array $item): array => [
                'id' => $item['id'],
                'url' => $item['url'],
                'active' => $item['active'],
                'label' => $item['label'],
                'icon' => $item['icon'],
                'count' => $item['count'],
            ],
            $items
        );
    }

    private function translate(mixed $label): string
    {
        return (string)($label instanceof Phrase ? $label : new Phrase((string)$label));
    }

    private function isAvailable(array $link): bool
    {
        try {
            return $this->flagsAllow($link) && $this->featuresAllow($link) && $this->conditionsAllow($link);
        } catch (Throwable) {
            return false;
        }
    }

    private function flagsAllow(array $link): bool
    {
        $paths = array_merge(
            empty($link['config']) ? [] : (array)$link['config'],
            (array)($link['ifconfig'] ?? [])
        );
        foreach ($paths as $path) {
            if (!is_string($path) || $path === '') {
                return false;
            }
            if (!$this->scopeConfig->isSetFlag($path, ScopeInterface::SCOPE_STORE)) {
                return false;
            }
        }

        return true;
    }

    private function featuresAllow(array $link): bool
    {
        $features = array_filter((array)($link['feature'] ?? []), static fn (mixed $name): bool => $name !== '');
        if ($features === []) {
            return true;
        }
        if ($this->features === null) {
            return false;
        }
        foreach ($features as $name) {
            if (!is_string($name) || !$this->features->isAvailable($name)) {
                return false;
            }
        }

        return true;
    }

    private function conditionsAllow(array $link): bool
    {
        if (!array_key_exists('condition', $link)) {
            return true;
        }
        $conditions = is_array($link['condition']) ? $link['condition'] : [$link['condition']];
        foreach ($conditions as $condition) {
            if (!$condition instanceof AccountLinkConditionInterface || $condition->isVisible() !== true) {
                return false;
            }
        }

        return true;
    }

    /**
     * Resolve one link's badge. Anything that is not a counter is treated as no
     * badge rather than an error: a broken third-party contribution should cost
     * a number on a nav item, not the whole account area.
     */
    private function countOf(mixed $counter): ?int
    {
        return $counter instanceof AccountNavCounterInterface ? $counter->getCount() : null;
    }

    /**
     * URL of the logout action (the sidebar's Sign Out link).
     */
    public function getLogoutUrl(): string
    {
        return $this->url->getUrl('customer/account/logout');
    }
}
