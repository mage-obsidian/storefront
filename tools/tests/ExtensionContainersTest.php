<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo\Test;

use DOMDocument;
use DOMXPath;
use PHPUnit\Framework\TestCase;

final class ExtensionContainersTest extends TestCase
{
    private const array CONTAINERS = [
        'product.info.extra' => 'packages/module-catalog/src/view/frontend/layout/catalog_product_view.xml',
        'product.info.addto' => 'packages/module-catalog/src/view/frontend/layout/catalog_product_view.xml',
        'product.info.social' => 'packages/module-catalog/src/view/frontend/layout/catalog_product_view.xml',
        'category.products.list.before' => 'packages/module-catalog/src/view/frontend/layout/catalog_category_view.xml',
        'category.products.list.after' => 'packages/module-catalog/src/view/frontend/layout/catalog_category_view.xml',
        'checkout.cart.form.before' => 'packages/module-checkout/src/view/frontend/layout/checkout_cart_index.xml',
        'checkout.cart.empty.widget' => 'packages/module-checkout/src/view/frontend/layout/checkout_cart_index.xml',
        'checkout.cart.methods' => 'packages/module-checkout/src/view/frontend/layout/checkout_cart_index.xml',
        'cart.discount' => 'packages/module-checkout/src/view/frontend/layout/checkout_cart_index.xml',
        'sales.order.info.links' => 'packages/module-sales/src/view/frontend/layout/sales_order_view.xml',
        'sales.order.info.buttons' => 'packages/module-sales/src/view/frontend/layout/sales_order_view.xml',
        'customer.form.register.fields.before' => 'packages/module-customer/src/view/frontend/layout/customer_account_create.xml',
        'form.additional.info' => 'packages/module-customer/src/view/frontend/layout/customer_account_create.xml',
        'wishlist.account.header' => 'packages/module-wishlist/src/view/frontend/layout/wishlist_index_index.xml',
        'wishlist.account.item.actions' => 'packages/module-wishlist/src/view/frontend/layout/wishlist_index_index.xml',
        'content.bottom' => 'packages/theme-base/Magento_Theme/layout/default.xml',
        'checkout.multishipping.shipping.address.after'
            => 'packages/module-multishipping/src/view/frontend/layout/multishipping_checkout_shipping.xml',
    ];

    /**
     * @return array<string, list<string>>
     */
    private static function declarations(): array
    {
        $root = dirname(__DIR__, 2);
        $files = array_merge(
            glob($root . '/packages/*/src/view/*/layout/*.xml') ?: [],
            glob($root . '/packages/theme-base/*/layout/*.xml') ?: [],
        );

        $declared = [];
        foreach ($files as $file) {
            $document = new DOMDocument();
            if (!@$document->load($file)) {
                continue;
            }
            foreach ((new DOMXPath($document))->query('//container[@name]') ?: [] as $container) {
                $declared[$container->getAttribute('name')][] = substr($file, strlen($root) + 1);
            }
        }

        return $declared;
    }

    public function testEveryExtensionContainerIsDeclaredInItsPage(): void
    {
        $declared = self::declarations();

        foreach (self::CONTAINERS as $name => $file) {
            self::assertContains($file, $declared[$name] ?? [], $name);
        }
    }

    public function testNoExtensionContainerIsDeclaredTwiceInTheSameHandle(): void
    {
        $declared = self::declarations();

        foreach (array_keys(self::CONTAINERS) as $name) {
            $files = $declared[$name] ?? [];
            self::assertSame($files, array_values(array_unique($files)), $name);
        }
    }

    public function testExtensionContainersCarryALabel(): void
    {
        $root = dirname(__DIR__, 2);

        foreach (array_unique(array_values(self::CONTAINERS)) as $file) {
            $document = new DOMDocument();
            $document->load($root . '/' . $file);
            foreach ((new DOMXPath($document))->query('//container[@name]') ?: [] as $container) {
                if (array_key_exists($container->getAttribute('name'), self::CONTAINERS)) {
                    self::assertNotSame('', $container->getAttribute('label'), $container->getAttribute('name'));
                }
            }
        }
    }
}
