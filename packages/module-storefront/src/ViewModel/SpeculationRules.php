<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\ViewModel;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\Store\Model\ScopeInterface;
use MageObsidian\Storefront\Model\PageTypeResolver;
use MageObsidian\Storefront\Model\Speculation\Eagerness;
use MageObsidian\Storefront\Model\Speculation\Mode;

/**
 * Builds the speculation-rules ruleset the browser uses to preload internal
 * links ahead of the click.
 *
 * `source: document` only ever matches `<a href>` navigations, which are GET.
 * Add-to-cart, wishlist and compare are forms POSTed through fetch in this
 * stack, so they are unreachable here — the exclusions below exist for the GET
 * links that really do mutate state (logout above all) and for destinations
 * where preloading buys nothing.
 */
class SpeculationRules implements ArgumentInterface
{
    public const string CONFIG_PATH = 'mage_obsidian/speculation/';
    public const string CONFIG_ENABLED = self::CONFIG_PATH . 'enabled';
    public const string CONFIG_MODE = self::CONFIG_PATH . 'mode';
    public const string CONFIG_EAGERNESS = self::CONFIG_PATH . 'eagerness';
    public const string CONFIG_EXCLUDE_PATHS = self::CONFIG_PATH . 'exclude_paths';
    public const string CONFIG_EXCLUDE_EXTENSIONS = self::CONFIG_PATH . 'exclude_extensions';
    public const string CONFIG_EXCLUDE_SELECTORS = self::CONFIG_PATH . 'exclude_selectors';
    public const string CONFIG_LISTING_EAGER_CARDS = self::CONFIG_PATH . 'listing_eager_cards';
    public const string CONFIG_PRODUCT_PRERENDER = self::CONFIG_PATH . 'product_prerender';

    public const int DEFAULT_LISTING_EAGER_CARDS = 2;
    public const int MAX_LISTING_EAGER_CARDS = 4;

    private const string CARD_LINK_SELECTOR = '.products-grid > :nth-child(-n+%d) .product-card__media';
    private const string ALL_CARD_LINKS_SELECTOR = '.products-grid .product-card__media';
    private const string ANCHORED_LINK_SELECTOR = '[href*="#"]';

    private const string SOURCE_DOCUMENT = 'document';
    private const string MATCH_ALL = '/*';

    /**
     * Links the browser must never preload regardless of configuration: a
     * `nofollow` target is one the site already declined to vouch for, and the
     * `target` variants leave this document, so the speculation is wasted.
     */
    public const array FIXED_EXCLUDED_PATTERNS = [
        '/*directory/currency/switch*',
        '/*stores/store/switch*',
        '/*stores/store/redirect*',
        '/*customer/account/logout*',
        '/*checkout/*',
    ];

    private const array UNSAFE_SELECTORS = [
        '[rel=nofollow]',
        '[target=_blank]',
        '[target=_parent]',
        '[target=_top]',
    ];

    /**
     * @param ScopeConfigInterface $scopeConfig
     */
    public function __construct(
        private readonly ScopeConfigInterface $scopeConfig,
        private readonly PageTypeResolver $pageTypeResolver
    ) {
    }

    /**
     * @return bool
     */
    public function isEnabled(): bool
    {
        return $this->scopeConfig->isSetFlag(self::CONFIG_ENABLED, ScopeInterface::SCOPE_STORE);
    }

    /**
     * @return Mode
     */
    public function getMode(): Mode
    {
        return Mode::fromConfig($this->getConfigValue(self::CONFIG_MODE));
    }

    /**
     * @return Eagerness
     */
    public function getEagerness(): Eagerness
    {
        return Eagerness::fromConfig($this->getConfigValue(self::CONFIG_EAGERNESS));
    }

    /**
     * @return array
     */
    public function getRules(): array
    {
        $mode = $this->getMode();
        $rules = [
            $mode->value => [
                [
                    'source' => self::SOURCE_DOCUMENT,
                    'where' => $this->buildWhere(),
                    'eagerness' => $this->getEagerness()->value,
                ],
            ],
        ];

        if (!$this->pageTypeResolver->resolve()->isListing()) {
            return $rules;
        }

        $cards = $this->getListingEagerCards();
        if ($cards > 0) {
            $rules[Mode::Prefetch->value][] = $this->buildSurfaceRule(
                sprintf(self::CARD_LINK_SELECTOR, $cards),
                Eagerness::Eager
            );
        }

        if ($mode !== Mode::Prerender && $this->isProductPrerenderEnabled()) {
            $rules[Mode::Prerender->value][] = $this->buildSurfaceRule(
                self::ALL_CARD_LINKS_SELECTOR,
                Eagerness::Moderate
            );
        }

        return $rules;
    }

    public function getListingEagerCards(): int
    {
        $value = $this->getConfigValue(self::CONFIG_LISTING_EAGER_CARDS);
        if ($value === null || !is_numeric($value)) {
            return self::DEFAULT_LISTING_EAGER_CARDS;
        }

        return max(0, min(self::MAX_LISTING_EAGER_CARDS, (int)$value));
    }

    public function isProductPrerenderEnabled(): bool
    {
        return $this->scopeConfig->isSetFlag(self::CONFIG_PRODUCT_PRERENDER, ScopeInterface::SCOPE_STORE);
    }

    /**
     * @return string
     */
    public function getRulesJson(): string
    {
        return json_encode($this->getRules(), JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_THROW_ON_ERROR);
    }

    /**
     * Path tokens the ruleset must refuse.
     *
     * @return string[]
     */
    public function getExcludedPaths(): array
    {
        // Each token has to stay within one path segment: a URLPattern group
        // cannot span a `/`, so "catalog/product_compare" would not compile.
        return array_values(array_filter(
            array_map(
                static fn(string $path): string => trim(trim($path), '/'),
                explode("\n", (string)$this->getConfigValue(self::CONFIG_EXCLUDE_PATHS))
            ),
            static fn(string $path): bool => $path !== '' && !str_contains($path, '/')
        ));
    }

    /**
     * File extensions the ruleset must refuse.
     *
     * @return string[]
     */
    public function getExcludedExtensions(): array
    {
        return array_values(array_filter(array_map(
            static fn(string $extension): string => ltrim(trim($extension), '.'),
            explode(',', (string)$this->getConfigValue(self::CONFIG_EXCLUDE_EXTENSIONS))
        )));
    }

    /**
     * Link selectors the ruleset must refuse.
     *
     * @return string[]
     */
    public function getExcludedSelectors(): array
    {
        return array_values(array_filter(array_map(
            'trim',
            explode("\n", (string)$this->getConfigValue(self::CONFIG_EXCLUDE_SELECTORS))
        )));
    }

    private function buildSurfaceRule(string $selector, Eagerness $eagerness): array
    {
        return [
            'source' => self::SOURCE_DOCUMENT,
            'where' => $this->buildWhere([
                ['selector_matches' => $selector],
                ['not' => ['selector_matches' => self::ANCHORED_LINK_SELECTOR]],
            ]),
            'eagerness' => $eagerness->value,
        ];
    }

    /**
     * @return array
     */
    private function buildWhere(array $extraConditions = []): array
    {
        $conditions = [['href_matches' => self::MATCH_ALL]];

        if ($paths = $this->getExcludedPaths()) {
            $conditions[] = [
                'not' => ['href_matches' => '/*(' . implode('|', $paths) . ')/*'],
            ];
        }

        foreach (self::FIXED_EXCLUDED_PATTERNS as $pattern) {
            $conditions[] = ['not' => ['href_matches' => $pattern]];
        }

        foreach ($this->getExcludedExtensions() as $extension) {
            $conditions[] = ['not' => ['href_matches' => '*.' . $extension]];
        }

        foreach ([...$this->getExcludedSelectors(), ...self::UNSAFE_SELECTORS] as $selector) {
            $conditions[] = ['not' => ['selector_matches' => $selector]];
        }

        return ['and' => [...$conditions, ...$extraConditions]];
    }

    /**
     * @param string $path
     * @return string|null
     */
    private function getConfigValue(string $path): ?string
    {
        $value = $this->scopeConfig->getValue($path, ScopeInterface::SCOPE_STORE);

        return is_scalar($value) ? (string)$value : null;
    }
}
