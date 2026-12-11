<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Plugin\GraphQl;

use Magento\Framework\App\FrontControllerInterface;
use Magento\Framework\App\Request\Http as HttpRequest;
use Magento\Framework\App\Response\Http as HttpResponse;
use Magento\Framework\App\ResponseInterface;
use Magento\Framework\Controller\Result\Json;
use Magento\Framework\Controller\Result\JsonFactory;
use MageObsidian\Storefront\Model\Theme\StoreFrontendTheme;
use MageObsidian\Storefront\Plugin\GraphQl\RequireJsonContentType;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class RequireJsonContentTypeTest extends TestCase
{
    public static function forbiddenContentTypes(): array
    {
        return [
            'text/plain' => ['text/plain'],
            'text/plain naming json in a parameter' => ['text/plain; charset=application/json'],
            'form-urlencoded' => ['application/x-www-form-urlencoded'],
            'multipart form' => ['multipart/form-data; boundary=x'],
            'missing' => [''],
        ];
    }

    #[DataProvider('forbiddenContentTypes')]
    public function testRejectsAPostThatABrowserCouldSendWithoutPreflight(string $contentType): void
    {
        $response = $this->createStub(HttpResponse::class);
        $json = $this->createMock(Json::class);
        $json->expects($this->once())
            ->method('setHttpResponseCode')
            ->with(RequireJsonContentType::STATUS_UNSUPPORTED_MEDIA_TYPE);
        $json->expects($this->once())
            ->method('setData')
            ->with([
                'errors' => [
                    [
                        'message' => RequireJsonContentType::MESSAGE,
                        'extensions' => ['category' => 'graphql-input'],
                    ],
                ],
            ]);
        $json->expects($this->once())->method('renderResult')->with($response);

        $proceeded = false;
        $result = $this->plugin(true, $json, $response)->aroundDispatch(
            $this->createStub(FrontControllerInterface::class),
            function () use (&$proceeded): ResponseInterface {
                $proceeded = true;
                return $this->createStub(ResponseInterface::class);
            },
            $this->request('POST', $contentType)
        );

        $this->assertFalse($proceeded);
        $this->assertSame($response, $result);
    }

    public static function acceptedContentTypes(): array
    {
        return [
            'json' => ['application/json'],
            'json with charset' => ['Application/JSON; charset=utf-8'],
            'graphql' => ['application/graphql'],
        ];
    }

    #[DataProvider('acceptedContentTypes')]
    public function testLetsAJsonPostThrough(string $contentType): void
    {
        $this->assertProceeds(true, $this->request('POST', $contentType));
    }

    public function testLeavesGetRequestsToCore(): void
    {
        $this->assertProceeds(true, $this->request('GET', 'text/plain'));
    }

    public function testLeavesAStoreWithoutAnObsidianThemeUnchanged(): void
    {
        $this->assertProceeds(false, $this->request('POST', 'text/plain'));
    }

    private function assertProceeds(bool $obsidianTheme, HttpRequest $request): void
    {
        $factory = $this->createMock(JsonFactory::class);
        $factory->expects($this->never())->method('create');
        $expected = $this->createStub(ResponseInterface::class);

        $plugin = new RequireJsonContentType(
            $this->storeTheme($obsidianTheme),
            $factory,
            $this->createStub(HttpResponse::class)
        );

        $result = $plugin->aroundDispatch(
            $this->createStub(FrontControllerInterface::class),
            static fn (HttpRequest $passed): ResponseInterface => $passed === $request ? $expected : throw new \LogicException(),
            $request
        );

        $this->assertSame($expected, $result);
    }

    private function plugin(bool $obsidianTheme, Json $json, HttpResponse $response): RequireJsonContentType
    {
        $factory = $this->createStub(JsonFactory::class);
        $factory->method('create')->willReturn($json);

        return new RequireJsonContentType($this->storeTheme($obsidianTheme), $factory, $response);
    }

    private function storeTheme(bool $obsidian): StoreFrontendTheme
    {
        $theme = $this->createStub(StoreFrontendTheme::class);
        $theme->method('isObsidian')->willReturn($obsidian);

        return $theme;
    }

    private function request(string $method, string $contentType): HttpRequest
    {
        $request = $this->createStub(HttpRequest::class);
        $request->method('isPost')->willReturn($method === 'POST');
        $request->method('getMethod')->willReturn($method);
        $request->method('getHeader')->willReturnCallback(
            static fn (string $name): string|false => strtolower($name) === 'content-type' ? $contentType : false
        );

        return $request;
    }
}
