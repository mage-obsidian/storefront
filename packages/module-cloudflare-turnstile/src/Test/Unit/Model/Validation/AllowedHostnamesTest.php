<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Test\Unit\Model\Validation;

use Magento\Framework\UrlInterface;
use MageObsidian\CloudflareTurnstile\Model\Validation\AllowedHostnames;
use PHPUnit\Framework\TestCase;

class AllowedHostnamesTest extends TestCase
{
    public function testAllowsTheHostsOfTheSecureAndTheUnsecureBaseUrlOfTheCurrentStoreView(): void
    {
        $urlBuilder = $this->createMock(UrlInterface::class);
        $urlBuilder->expects($this->exactly(2))
            ->method('getBaseUrl')
            ->willReturnCallback(static fn (array $params): string => $params['_secure']
                ? 'https://secure.shop.example:8443/es/'
                : 'http://Shop.Example/');

        $this->assertSame(['shop.example', 'secure.shop.example'], (new AllowedHostnames($urlBuilder))->get());
    }

    public function testAsksForTheWebBaseUrlNotTheStaticOrMediaOne(): void
    {
        $asked = [];
        $urlBuilder = $this->createStub(UrlInterface::class);
        $urlBuilder->method('getBaseUrl')->willReturnCallback(static function (array $params) use (&$asked): string {
            $asked[] = $params;

            return 'https://shop.example/';
        });

        (new AllowedHostnames($urlBuilder))->get();

        $this->assertSame(
            [['_type' => 'web', '_secure' => false], ['_type' => 'web', '_secure' => true]],
            $asked
        );
    }

    public function testListsAHostOnceWhenBothBaseUrlsShareIt(): void
    {
        $urlBuilder = $this->createStub(UrlInterface::class);
        $urlBuilder->method('getBaseUrl')->willReturn('https://shop.example/');

        $this->assertSame(['shop.example'], (new AllowedHostnames($urlBuilder))->get());
    }

    public function testIgnoresABaseUrlWithoutAHost(): void
    {
        $urlBuilder = $this->createStub(UrlInterface::class);
        $urlBuilder->method('getBaseUrl')->willReturnCallback(
            static fn (array $params): string => $params['_secure'] ? 'https://shop.example/' : '{{base_url}}'
        );

        $this->assertSame(['shop.example'], (new AllowedHostnames($urlBuilder))->get());
    }

    public function testAllowsNothingWhenTheBaseUrlCannotBeResolved(): void
    {
        $urlBuilder = $this->createStub(UrlInterface::class);
        $urlBuilder->method('getBaseUrl')->willThrowException(new \RuntimeException('no store'));

        $this->assertSame([], (new AllowedHostnames($urlBuilder))->get());
    }
}
