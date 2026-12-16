<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\Header;

use MageObsidian\Storefront\Model\Header\Mode;
use MageObsidian\Storefront\Model\Header\Source\ModeOptions;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class ModeTest extends TestCase
{
    #[DataProvider('configValues')]
    public function testFromConfigFallsBackToNative(?string $value, Mode $expected): void
    {
        $this->assertSame($expected, Mode::fromConfig($value));
    }

    public static function configValues(): array
    {
        return [
            'native' => ['native', Mode::Native],
            'islands' => ['islands', Mode::Islands],
            'unset' => [null, Mode::Native],
            'empty' => ['', Mode::Native],
            'unknown' => ['vue', Mode::Native],
        ];
    }

    public function testEveryModeIsOfferedInTheAdminField(): void
    {
        $values = array_column((new ModeOptions())->toOptionArray(), 'value');

        $this->assertSame(['native', 'islands'], $values);
    }

    public function testEveryModeHasALabel(): void
    {
        foreach (Mode::cases() as $mode) {
            $this->assertNotSame('', $mode->label());
        }
    }
}
