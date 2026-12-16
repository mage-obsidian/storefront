<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\ViewModel;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Store\Model\ScopeInterface;
use MageObsidian\Storefront\Model\Header\Mode;
use MageObsidian\Storefront\ViewModel\HeaderMode;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class HeaderModeTest extends TestCase
{
    private function viewModel(mixed $stored): HeaderMode
    {
        $scopeConfig = $this->createMock(ScopeConfigInterface::class);
        $scopeConfig->method('getValue')
            ->with(HeaderMode::CONFIG_PATH, ScopeInterface::SCOPE_STORE)
            ->willReturn($stored);

        return new HeaderMode($scopeConfig);
    }

    public function testConfigPathMatchesTheShippedDefault(): void
    {
        $this->assertSame('mage_obsidian/storefront/header_mode', HeaderMode::CONFIG_PATH);
    }

    #[DataProvider('storedValues')]
    public function testResolvesTheModeOfTheStoreView(mixed $stored, Mode $mode, bool $native): void
    {
        $viewModel = $this->viewModel($stored);

        $this->assertSame($mode, $viewModel->getMode());
        $this->assertSame($native, $viewModel->isNative());
        $this->assertSame(!$native, $viewModel->isIslands());
    }

    public static function storedValues(): array
    {
        return [
            'native' => ['native', Mode::Native, true],
            'islands' => ['islands', Mode::Islands, false],
            'nothing stored' => [null, Mode::Native, true],
            'garbage' => ['legacy', Mode::Native, true],
            'array from a broken scope' => [['native'], Mode::Native, true],
        ];
    }

    public function testTwoStoreViewsResolveIndependently(): void
    {
        $this->assertTrue($this->viewModel('native')->isNative());
        $this->assertTrue($this->viewModel('islands')->isIslands());
    }
}
