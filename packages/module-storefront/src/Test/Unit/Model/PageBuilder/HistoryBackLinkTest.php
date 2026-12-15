<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\PageBuilder;

use MageObsidian\Storefront\Model\PageBuilder\HistoryBackLink;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class HistoryBackLinkTest extends TestCase
{
    #[DataProvider('nativeHandlersProvider')]
    public function testRewritesNative404HistoryBackHandlersWithoutInlineOnclick(string $handler): void
    {
        $rewriter = new HistoryBackLink();
        $html = sprintf('<li><a href="#" onclick="%s">Go back</a> to the previous page.</li>', $handler);

        $rewritten = $rewriter->rewrite($html);

        $this->assertStringNotContainsString('onclick', $rewritten);
        $this->assertSame('<li><a href="#" data-history-back>Go back</a> to the previous page.</li>', $rewritten);
    }

    public static function nativeHandlersProvider(): array
    {
        return [
            'go_back_with_return_false' => ['history.go(-1); return false;'],
            'history_back_with_return_false' => ['history.back(); return false;'],
            'history_back_plain' => ['history.back()'],
            'window_history_back' => ['window.history.back(); return false;'],
            'window_history_go' => ['window.history.go(-1);'],
        ];
    }

    #[DataProvider('nonNativeMarkupProvider')]
    public function testLeavesArbitraryHandlersAndNonAnchorsUntouched(string $markup): void
    {
        $rewriter = new HistoryBackLink();

        $this->assertSame($markup, $rewriter->rewrite($markup));
    }

    public static function nonNativeMarkupProvider(): array
    {
        return [
            'arbitrary_js' => ['<a href="#" onclick="alert(1)">x</a>'],
            'history_forward' => ['<a href="#" onclick="history.go(1)">x</a>'],
            'chained_statement' => ['<a href="#" onclick="history.back(); alert(1);">x</a>'],
            'button_element' => ['<button onclick="history.back()">x</button>'],
        ];
    }
}
