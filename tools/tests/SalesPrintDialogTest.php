<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Monorepo\Test;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class SalesPrintDialogTest extends TestCase
{
    private const LAYOUTS = '/packages/module-sales/src/view/frontend/layout/';

    public static function printHandles(): array
    {
        return [
            'order' => ['sales_order_print'],
            'invoice' => ['sales_order_printinvoice'],
            'shipment' => ['sales_order_printshipment'],
            'credit memo' => ['sales_order_printcreditmemo'],
        ];
    }

    #[DataProvider('printHandles')]
    public function testThePrintablePageOpensThePrintDialog(string $handle): void
    {
        $layout = simplexml_load_file(dirname(__DIR__, 2) . self::LAYOUTS . $handle . '.xml');

        $dialog = $layout->xpath(
            '//referenceContainer[@name="content"]/block[@template="Magento_Theme::html/print.phtml"]'
        );

        self::assertCount(1, $dialog);
    }

    #[DataProvider('printHandles')]
    public function testTheGuestPageReusesTheSignedInDocument(string $handle): void
    {
        $guest = str_replace('sales_order_', 'sales_guest_', $handle);
        $layout = simplexml_load_file(dirname(__DIR__, 2) . self::LAYOUTS . $guest . '.xml');

        self::assertSame([$handle], array_map('strval', $layout->xpath('//update/@handle')));
    }
}
