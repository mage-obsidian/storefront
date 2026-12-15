<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\Totals;

use Magento\Sales\Model\Order\Pdf\Config;
use MageObsidian\Storefront\Model\Totals\PdfTotals;
use MageObsidian\Storefront\Model\Totals\TotalRowPolicy;
use PHPUnit\Framework\TestCase;

class TotalRowPolicyTest extends TestCase
{
    private const array PDF = [
        'subtotal' => ['title' => 'Subtotal', 'source_field' => 'subtotal', 'display_zero' => 'true', 'sort_order' => '100'],
        'discount' => ['title' => 'Discount', 'source_field' => 'discount_amount', 'display_zero' => 'false', 'sort_order' => '200'],
        'tax' => ['title' => 'Tax', 'source_field' => 'tax_amount', 'display_zero' => 'false', 'sort_order' => '300'],
        'shipping' => ['title' => 'Shipping & Handling', 'source_field' => 'shipping_amount', 'display_zero' => 'false', 'sort_order' => '400'],
        'grand_total' => ['title' => 'Grand Total', 'source_field' => 'grand_total', 'display_zero' => 'true', 'sort_order' => '900'],
    ];

    private function policy(array $arguments = []): TotalRowPolicy
    {
        $config = $this->createStub(Config::class);
        $config->method('getTotals')->willReturn(self::PDF);

        return new TotalRowPolicy(new PdfTotals($config), ...$arguments);
    }

    private static function entry(string $code, float|null $amount, string $label = ''): array
    {
        return ['code' => $code, 'label' => $label, 'amount' => $amount];
    }

    private function codes(array $entries): array
    {
        return array_column($entries, 'code');
    }

    public function testAZeroRowThatPdfXmlDoesNotDisplayAtZeroIsHidden(): void
    {
        $rows = $this->policy()->arrange([self::entry('subtotal', 10.0), self::entry('shipping', 0.0)]);

        $this->assertSame(['subtotal'], $this->codes($rows));
    }

    public function testAZeroRowThatPdfXmlDisplaysAtZeroStays(): void
    {
        $rows = $this->policy()->arrange([self::entry('subtotal', 0.0)]);

        $this->assertSame(['subtotal'], $this->codes($rows));
    }

    public function testTheStoreCanForceAZeroRowToShow(): void
    {
        $rows = $this->policy(['displayZero' => ['shipping' => true]])->arrange([self::entry('shipping', 0.0)]);

        $this->assertSame(['shipping'], $this->codes($rows));
    }

    public function testTheStoreCanHideARowOutright(): void
    {
        $rows = $this->policy(['hidden' => ['discount' => true]])->arrange([self::entry('discount', -5.0)]);

        $this->assertSame([], $rows);
    }

    public function testAZeroTaxRowIsLeftToTheTaxModulesOwnSetting(): void
    {
        $rows = $this->policy()->arrange([self::entry('tax', 0.0)]);

        $this->assertSame(['tax'], $this->codes($rows));
    }

    public function testTaxRowsCanBeLeftOutAsAGroup(): void
    {
        $rows = $this->policy(['showTax' => false])->arrange([
            self::entry('subtotal', 10.0),
            self::entry('tax', 2.0),
            self::entry('tax_detail', 2.0),
            self::entry('grand_total', 12.0),
        ]);

        $this->assertSame(['subtotal', 'grand_total'], $this->codes($rows));
    }

    public function testACodeNobodyDeclaredIsNeverFilteredAtZero(): void
    {
        $rows = $this->policy()->arrange([self::entry('store_credit', 0.0, 'Store Credit')]);

        $this->assertSame(['store_credit'], $this->codes($rows));
    }

    public function testARowWithoutAnAmountIsKept(): void
    {
        $this->assertSame(['shipping'], $this->codes($this->policy()->arrange([self::entry('shipping', null)])));
    }

    public function testTheLabelComesFromTheStoreThenTheSourceThenPdfXml(): void
    {
        $policy = $this->policy(['labels' => ['subtotal' => 'Items total']]);
        $rows = $policy->arrange([
            self::entry('subtotal', 1.0, 'Subtotal'),
            self::entry('discount', -1.0, 'Welcome offer'),
            self::entry('shipping', 1.0, ''),
        ]);

        $this->assertSame(['Items total', 'Welcome offer', 'Shipping & Handling'], array_column($rows, 'label'));
    }

    public function testTheRowsKeepTheirOrderWhenNobodyDeclaredAnother(): void
    {
        $rows = $this->policy()->arrange([
            self::entry('store_credit', 1.0),
            self::entry('rewards', 1.0),
        ]);

        $this->assertSame(['store_credit', 'rewards'], $this->codes($rows));
    }

    public function testDeclaredRowsFollowPdfXmlOrder(): void
    {
        $rows = $this->policy()->arrange([
            self::entry('grand_total', 12.0),
            self::entry('subtotal', 10.0),
            self::entry('shipping', 2.0),
        ]);

        $this->assertSame(['subtotal', 'shipping', 'grand_total'], $this->codes($rows));
    }

    public function testUndeclaredRowsStayWhereTheyWereWhileTheDeclaredOnesAreSortedAround(): void
    {
        $rows = $this->policy()->arrange([
            self::entry('grand_total', 12.0),
            self::entry('store_credit', 1.0),
            self::entry('subtotal', 10.0),
        ]);

        $this->assertSame(['subtotal', 'store_credit', 'grand_total'], $this->codes($rows));
    }

    public function testTheStoreCanReorderRows(): void
    {
        $rows = $this->policy(['order' => ['shipping' => 50]])->arrange([
            self::entry('subtotal', 10.0),
            self::entry('shipping', 2.0),
            self::entry('discount', -1.0),
        ]);

        $this->assertSame(['shipping', 'subtotal', 'discount'], $this->codes($rows));
    }

    public function testTheGrandTotalIsEmphasisedByDefault(): void
    {
        $rows = $this->policy()->arrange([self::entry('subtotal', 1.0), self::entry('grand_total', 1.0)]);

        $this->assertSame([false, true], array_column($rows, 'emphasised'));
    }

    public function testEveryOtherKeyOfARowSurvives(): void
    {
        $rows = $this->policy()->arrange([['code' => 'subtotal', 'label' => 'S', 'amount' => 1.0, 'item' => 'payload']]);

        $this->assertSame('payload', $rows[0]['item']);
    }

    public function testAnEntryWithoutACodeIsDropped(): void
    {
        $this->assertSame([], $this->policy()->arrange([['label' => 'x', 'amount' => 1.0]]));
    }

    public function testItDescribesItselfForTheClient(): void
    {
        $described = $this->policy([
            'hidden' => ['discount' => '1', 'tax' => '0'],
            'order' => ['shipping' => '50', 'bad' => 'x'],
            'labels' => ['subtotal' => ' Items ', 'grand_total' => ''],
            'displayZero' => ['shipping' => 'true'],
            'showTax' => false,
        ])->toArray();

        $this->assertSame(['discount'], $described['hidden']);
        $this->assertSame(['shipping' => 50], $described['order']);
        $this->assertSame(['subtotal' => 'Items'], $described['labels']);
        $this->assertSame(['shipping' => true], $described['displayZero']);
        $this->assertFalse($described['showTax']);
        $this->assertSame(['grand_total'], $described['emphasised']);
        $this->assertSame(
            ['title' => 'Discount', 'displayZero' => false, 'sortOrder' => 200],
            $described['definitions']['discount']
        );
    }
}
