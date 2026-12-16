<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Plugin\App\Response;

use Laminas\Http\Header\HeaderInterface;
use Magento\Framework\App\Http\Context;
use Magento\Framework\App\Request\Http as HttpRequest;
use Magento\Framework\App\Response\Http as HttpResponse;
use MageObsidian\Storefront\Model\Theme\StoreFrontendTheme;
use MageObsidian\Storefront\Plugin\App\Response\ClearPreparedPages;
use MageObsidian\Storefront\ViewModel\SpeculationRules;
use PHPUnit\Framework\TestCase;

class ClearPreparedPagesTest extends TestCase
{
    protected function setUp(): void
    {
        if (!class_exists(HttpResponse::class)) {
            $this->markTestSkipped('Magento framework is not available in this runtime.');
        }
    }

    private function plugin(
        ?string $received,
        ?string $current,
        bool $speculation = true,
        bool $obsidian = true
    ): ClearPreparedPages {
        $request = $this->createStub(HttpRequest::class);
        $request->method('getCookie')->willReturn($received ?? '');

        $context = $this->createStub(Context::class);
        $context->method('getVaryString')->willReturn($current);

        $speculationRules = $this->createStub(SpeculationRules::class);
        $speculationRules->method('isEnabled')->willReturn($speculation);

        $theme = $this->createStub(StoreFrontendTheme::class);
        $theme->method('isObsidian')->willReturn($obsidian);

        return new ClearPreparedPages($request, $context, $speculationRules, $theme);
    }

    private function response(?string $cacheControl = 'no-store, no-cache, must-revalidate'): HttpResponse
    {
        $response = $this->createMock(HttpResponse::class);
        if ($cacheControl === null) {
            $response->method('getHeader')->willReturn(false);

            return $response;
        }
        $header = $this->createStub(HeaderInterface::class);
        $header->method('getFieldValue')->willReturn($cacheControl);
        $response->method('getHeader')->with('Cache-Control')->willReturn($header);

        return $response;
    }

    private function expectsClear(HttpResponse $response): void
    {
        $response->expects($this->once())
            ->method('setHeader')
            ->with('Clear-Site-Data', '"prefetchCache", "prerenderCache"', true);
    }

    public function testCurrencyOrStoreChangeClearsPreparedPages(): void
    {
        $response = $this->response();
        $this->expectsClear($response);

        $this->plugin('hash-usd', 'hash-eur')->beforeSendVary($response);
    }

    public function testSigningInClearsPreparedPages(): void
    {
        $response = $this->response();
        $this->expectsClear($response);

        $this->plugin(null, 'hash-customer-group')->beforeSendVary($response);
    }

    public function testSigningOutClearsPreparedPages(): void
    {
        $response = $this->response();
        $this->expectsClear($response);

        $this->plugin('hash-customer-group', null)->beforeSendVary($response);
    }

    public function testAnUnchangedContextAsksForNothing(): void
    {
        $response = $this->response();
        $response->expects($this->never())->method('setHeader');

        $this->plugin('hash-usd', 'hash-usd')->beforeSendVary($response);
    }

    public function testAVisitorWithoutAnyContextAsksForNothing(): void
    {
        $response = $this->response();
        $response->expects($this->never())->method('setHeader');

        $this->plugin(null, null)->beforeSendVary($response);
    }

    public function testAPubliclyCacheablePageNeverStoresTheInstruction(): void
    {
        $response = $this->response('public, max-age=86400, s-maxage=86400');
        $response->expects($this->never())->method('setHeader');

        $this->plugin('hash-usd', 'hash-eur')->beforeSendVary($response);
    }

    public function testAResponseWithoutCacheControlStillClears(): void
    {
        $response = $this->response(null);
        $this->expectsClear($response);

        $this->plugin('hash-usd', 'hash-eur')->beforeSendVary($response);
    }

    public function testNothingIsSentWhenSpeculationIsOff(): void
    {
        $response = $this->response();
        $response->expects($this->never())->method('setHeader');

        $this->plugin('hash-usd', 'hash-eur', speculation: false)->beforeSendVary($response);
    }

    public function testNothingIsSentOutsideAMageObsidianTheme(): void
    {
        $response = $this->response();
        $response->expects($this->never())->method('setHeader');

        $this->plugin('hash-usd', 'hash-eur', obsidian: false)->beforeSendVary($response);
    }

    public function testItNeverWipesCookiesStorageOrTheWholeCache(): void
    {
        $directives = array_map('trim', explode(',', ClearPreparedPages::DIRECTIVES));

        self::assertSame(['"prefetchCache"', '"prerenderCache"'], $directives);
        foreach (['"cache"', '"cookies"', '"storage"', '"*"', '"executionContexts"'] as $forbidden) {
            self::assertNotContains($forbidden, $directives);
        }
    }
}
