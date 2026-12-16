<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model;

enum PageType: string
{
    case Home = 'home';
    case Category = 'category';
    case Product = 'product';
    case Cart = 'cart';
    case Checkout = 'checkout';
    case Search = 'search';
    case Cms = 'cms';
    case Account = 'account';
    case Other = 'other';

    public static function fromActionName(string $actionName): self
    {
        return match (true) {
            $actionName === 'cms_index_index' => self::Home,
            $actionName === 'catalog_category_view' => self::Category,
            $actionName === 'catalog_product_view' => self::Product,
            $actionName === 'checkout_cart_index' => self::Cart,
            str_starts_with($actionName, 'checkout_'),
            str_starts_with($actionName, 'multishipping_') => self::Checkout,
            str_starts_with($actionName, 'catalogsearch_') => self::Search,
            $actionName === 'cms_page_view' => self::Cms,
            str_starts_with($actionName, 'customer_'),
            str_starts_with($actionName, 'sales_order_'),
            str_starts_with($actionName, 'wishlist_index_') => self::Account,
            default => self::Other,
        };
    }

    public function isListing(): bool
    {
        return $this === self::Category || $this === self::Search;
    }
}
