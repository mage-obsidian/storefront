<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Plugin\Cms;

use Magento\Framework\App\Response\Http as HttpResponse;
use Magento\Framework\Controller\ResultInterface;
use MageObsidian\ModernFrontend\Controller\Cms\Css;
use MageObsidian\Storefront\Plugin\Cms\MarkDeltaCssNotCacheable;
use PHPUnit\Framework\TestCase;

class MarkDeltaCssNotCacheableTest extends TestCase
{
    public function testMarksHttpResponseNotCacheableFor200And304Responses(): void
    {
        $plugin = new MarkDeltaCssNotCacheable();
        $controller = $this->createStub(Css::class);
        $response = $this->createMock(HttpResponse::class);
        $response->expects($this->once())->method('setMetadata')->with('NotCacheable', true);

        $this->assertSame($response, $plugin->afterExecute($controller, $response));
    }

    public function testPassesThroughNonHttpResultObjectsUntouched(): void
    {
        $plugin = new MarkDeltaCssNotCacheable();
        $controller = $this->createStub(Css::class);
        $result = $this->createStub(ResultInterface::class);

        $this->assertSame($result, $plugin->afterExecute($controller, $result));
    }
}
