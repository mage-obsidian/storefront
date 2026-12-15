<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\Template\Extension;

use MageObsidian\Storefront\Model\MoneyFormatter;
use MageObsidian\Storefront\Model\Template\Extension\PriceExtension;
use PHPUnit\Framework\TestCase;
use Twig\Environment;
use Twig\Loader\ArrayLoader;

/**
 * The commerce Twig extension, registered on the engine via the storefront's
 * di.xml (dogfooding the new extensibility). PriceCurrency::format() returns
 * markup (<span class="price">…</span>) when the container is included, so the
 * filter MUST be flagged safe — the mirror of render_vue's non-escaping test.
 * Needs Twig + Magento Pricing types → runs in a Magento root (see phpunit.ci.xml).
 */
class PriceExtensionTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(Environment::class)) {
            $this->markTestSkipped('Twig is not installed in this runtime.');
        }
    }

    private function render(string $template, MoneyFormatter $moneyFormatter): string
    {
        $environment = new Environment(new ArrayLoader(['t' => $template]), ['cache' => false, 'autoescape' => 'html']);
        $environment->addExtension(new PriceExtension($moneyFormatter));

        return $environment->render('t');
    }

    public function testPriceFilterOutputIsNotEscaped(): void
    {
        $moneyFormatter = $this->createMock(MoneyFormatter::class);
        $moneyFormatter->method('format')->willReturn('<span class="price">$1,234.00</span>');

        $output = $this->render('{{ 1234|price }}', $moneyFormatter);

        $this->assertStringContainsString('<span class="price">$1,234.00</span>', $output);
        $this->assertStringNotContainsString('&lt;span', $output);
    }

    public function testPriceWithoutContainerPassesFlag(): void
    {
        $moneyFormatter = $this->createMock(MoneyFormatter::class);
        $moneyFormatter->expects($this->once())->method('format')
            ->with(1234, false, null)
            ->willReturn('$1,234.00');

        $this->assertStringContainsString('$1,234.00', $this->render('{{ 1234|price(false) }}', $moneyFormatter));
    }

    public function testCurrencyFilterForwardsTheCurrencyCode(): void
    {
        $moneyFormatter = $this->createMock(MoneyFormatter::class);
        $moneyFormatter->expects($this->once())->method('format')
            ->with(1234, true, 'EUR')
            ->willReturn('&euro;1.234,00');

        $output = $this->render("{{ 1234|currency('EUR') }}", $moneyFormatter);

        $this->assertStringContainsString('&euro;1.234,00', $output);
    }
}
