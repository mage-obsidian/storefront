<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model;

use Magento\Framework\App\Request\Http;
use MageObsidian\Storefront\Model\PageType;
use MageObsidian\Storefront\Model\PageTypeResolver;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class PageTypeTest extends TestCase
{
    public static function actions(): array
    {
        return [
            'home' => ['cms_index_index', PageType::Home],
            'category' => ['catalog_category_view', PageType::Category],
            'product' => ['catalog_product_view', PageType::Product],
            'cart' => ['checkout_cart_index', PageType::Cart],
            'checkout' => ['checkout_index_index', PageType::Checkout],
            'checkout success' => ['checkout_onepage_success', PageType::Checkout],
            'multishipping' => ['multishipping_checkout_billing', PageType::Checkout],
            'search' => ['catalogsearch_result_index', PageType::Search],
            'advanced search' => ['catalogsearch_advanced_result', PageType::Search],
            'cms' => ['cms_page_view', PageType::Cms],
            'account' => ['customer_account_index', PageType::Account],
            'orders' => ['sales_order_history', PageType::Account],
            'wishlist' => ['wishlist_index_index', PageType::Account],
            'anything else' => ['contact_index_index', PageType::Other],
            'empty' => ['', PageType::Other],
        ];
    }

    #[DataProvider('actions')]
    public function testMapsTheActionToAPageType(string $action, PageType $expected): void
    {
        self::assertSame($expected, PageType::fromActionName($action));
    }

    public function testOnlyCategoryAndSearchAreListings(): void
    {
        $listings = array_filter(PageType::cases(), static fn(PageType $type): bool => $type->isListing());

        self::assertSame([PageType::Category, PageType::Search], array_values($listings));
    }

    public function testValuesAreTheNamesTheEventSchemaAccepts(): void
    {
        self::assertSame(
            ['home', 'category', 'product', 'cart', 'checkout', 'search', 'cms', 'account', 'other'],
            array_map(static fn(PageType $type): string => $type->value, PageType::cases())
        );
    }

    public function testResolverReadsTheRequestAction(): void
    {
        if (!class_exists(Http::class)) {
            $this->markTestSkipped('Magento framework is not available in this runtime.');
        }
        $request = $this->createStub(Http::class);
        $request->method('getFullActionName')->willReturn('catalog_category_view');

        self::assertSame(PageType::Category, (new PageTypeResolver($request))->resolve());
    }
}
