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
use PHPUnit\Framework\TestCase;

class PdfTotalsTest extends TestCase
{
    private const array DECLARED = [
        'subtotal' => [
            'title' => 'Subtotal',
            'source_field' => 'subtotal',
            'font_size' => '7',
            'display_zero' => 'true',
            'sort_order' => '100',
        ],
        'discount' => [
            'title' => 'Discount',
            'source_field' => 'discount_amount',
            'title_source_field' => 'discount_description',
            'display_zero' => 'false',
            'sort_order' => '200',
        ],
        'adjustment' => ['model' => 'Vendor\\Model'],
    ];

    private function totals(array $declared): PdfTotals
    {
        $config = $this->createStub(Config::class);
        $config->method('getTotals')->willReturn($declared);

        return new PdfTotals($config);
    }

    public function testItNormalisesWhatPdfXmlDeclares(): void
    {
        $definitions = $this->totals(self::DECLARED)->all();

        $this->assertSame(
            [
                'title' => 'Discount',
                'sourceField' => 'discount_amount',
                'titleSourceField' => 'discount_description',
                'displayZero' => false,
                'sortOrder' => 200,
            ],
            $definitions['discount']
        );
        $this->assertTrue($definitions['subtotal']['displayZero']);
        $this->assertSame(100, $definitions['subtotal']['sortOrder']);
    }

    public function testATotalThatOnlyNamesAModelKeepsEverythingUndeclared(): void
    {
        $definition = $this->totals(self::DECLARED)->get('adjustment');

        $this->assertSame(['title' => '', 'sourceField' => '', 'titleSourceField' => '', 'displayZero' => null, 'sortOrder' => null], $definition);
    }

    public function testAnUnknownCodeHasNoDefinition(): void
    {
        $this->assertNull($this->totals(self::DECLARED)->get('nope'));
    }

    public function testMalformedEntriesAreIgnored(): void
    {
        $definitions = $this->totals(['subtotal' => 'oops', '' => ['title' => 'x'], 'ok' => ['title' => 'Ok']])->all();

        $this->assertSame(['ok'], array_keys($definitions));
    }

    public function testAFailingConfigYieldsNoDefinitions(): void
    {
        $config = $this->createStub(Config::class);
        $config->method('getTotals')->willThrowException(new \RuntimeException('boom'));

        $this->assertSame([], (new PdfTotals($config))->all());
    }

    public function testTheConfigIsReadOnce(): void
    {
        $config = $this->createMock(Config::class);
        $config->expects($this->once())->method('getTotals')->willReturn(self::DECLARED);
        $totals = new PdfTotals($config);

        $totals->all();
        $totals->get('subtotal');
        $totals->all();
    }
}
