<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Test\Unit\Service\Product;

use Magento\Catalog\Model\Product;
use Magento\Framework\DataObject;
use Magento\Weee\Helper\Data as WeeeHelper;
use MageObsidian\Catalog\Service\Product\VariantFpt;
use PHPUnit\Framework\TestCase;

class VariantFptTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(WeeeHelper::class)) {
            $this->markTestSkipped('Magento Weee is not available in this runtime.');
        }
    }

    private function variant(int $id): Product
    {
        $product = $this->createStub(Product::class);
        $product->method('getId')->willReturn($id);

        return $product;
    }

    private function attribute(string $code, string $name, float $amount, ?float $exclTax = null): DataObject
    {
        return new DataObject(['code' => $code, 'name' => $name, 'amount' => $amount, 'amount_excl_tax' => $exclTax]);
    }

    private function weee(array $byVariant, bool $enabled = true, array $display = []): WeeeHelper
    {
        $weee = $this->createStub(WeeeHelper::class);
        $weee->method('isEnabled')->willReturn($enabled);
        $weee->method('isDisplayInclDesc')->willReturn($display['incl_desc'] ?? false);
        $weee->method('isDisplayExclDescIncl')->willReturn($display['excl_desc_incl'] ?? false);
        $weee->method('getProductWeeeAttributesForDisplay')->willReturnCallback(
            static fn (Product $product): array => $byVariant[(int)$product->getId()] ?? []
        );

        return $weee;
    }

    public function testExposesTheFixedProductTaxLinesAndTotalOfEveryVariant(): void
    {
        $weee = $this->weee([
            10 => [$this->attribute('recycling', 'Recycling fee', 2.5, 2.0), $this->attribute('battery', 'Battery', 1.0)],
            11 => [$this->attribute('recycling', 'Recycling fee', 3.0)],
        ], true, ['incl_desc' => true]);

        $result = (new VariantFpt($weee))->build([$this->variant(10), $this->variant(11)]);

        $this->assertSame(['lines' => true, 'total' => false], $result['display']);
        $this->assertSame(3.5, $result['variants'][10]['total']);
        $this->assertSame(
            ['code' => 'recycling', 'label' => 'Recycling fee', 'amount' => 2.5, 'amountExclTax' => 2.0],
            $result['variants'][10]['lines'][0]
        );
        $this->assertSame(1.0, $result['variants'][10]['lines'][1]['amountExclTax']);
        $this->assertSame(3.0, $result['variants'][11]['total']);
    }

    public function testVariantsWithoutFixedProductTaxAreOmitted(): void
    {
        $weee = $this->weee([10 => [$this->attribute('recycling', 'Recycling fee', 2.5)]]);

        $result = (new VariantFpt($weee))->build([$this->variant(10), $this->variant(11)]);

        $this->assertSame([10], array_keys($result['variants']));
    }

    public function testZeroAmountLinesAreDropped(): void
    {
        $weee = $this->weee([10 => [$this->attribute('empty', 'Empty', 0.0)]]);

        $this->assertSame([], (new VariantFpt($weee))->build([$this->variant(10)])['variants']);
    }

    public function testExposesNothingWhenFixedProductTaxIsDisabled(): void
    {
        $weee = $this->createMock(WeeeHelper::class);
        $weee->method('isEnabled')->willReturn(false);
        $weee->expects($this->never())->method('getProductWeeeAttributesForDisplay');

        $result = (new VariantFpt($weee))->build([$this->variant(10)]);

        $this->assertSame(['display' => ['lines' => false, 'total' => false], 'variants' => []], $result);
    }

    public function testTheTotalDisplayModeAlsoShowsTheLines(): void
    {
        $weee = $this->weee([], true, ['excl_desc_incl' => true]);

        $this->assertSame(['lines' => true, 'total' => true], (new VariantFpt($weee))->build([])['display']);
    }

    public function testAVariantWhoseLookupFailsIsLeftOut(): void
    {
        $weee = $this->createStub(WeeeHelper::class);
        $weee->method('isEnabled')->willReturn(true);
        $weee->method('getProductWeeeAttributesForDisplay')->willThrowException(new \RuntimeException('boom'));

        $this->assertSame([], (new VariantFpt($weee))->build([$this->variant(10)])['variants']);
    }
}
