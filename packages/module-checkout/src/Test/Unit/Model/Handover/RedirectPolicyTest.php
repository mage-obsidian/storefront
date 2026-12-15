<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Model\Handover;

use Magento\Framework\UrlInterface;
use MageObsidian\Checkout\Model\Handover\RedirectPolicy;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class RedirectPolicyTest extends TestCase
{
    private function policy(array $allowedHosts = []): RedirectPolicy
    {
        $urlBuilder = $this->createStub(UrlInterface::class);
        $urlBuilder->method('getBaseUrl')->willReturn('https://shop.test/');

        return new RedirectPolicy($urlBuilder, $allowedHosts);
    }

    #[DataProvider('trusted')]
    public function testItAllowsWhatTheStoreTrusts(string $url): void
    {
        $this->assertTrue($this->policy(['pay.gateway.test', '*.bank.test'])->allows($url));
    }

    public static function trusted(): array
    {
        return [
            'same origin' => ['https://shop.test/checkout/onepage/success'],
            'same host other case' => ['https://SHOP.test/x'],
            'relative path' => ['/checkout/onepage/success'],
            'declared host' => ['https://pay.gateway.test/session/abc?x=1'],
            'declared wildcard' => ['https://secure.bank.test/3ds'],
        ];
    }

    #[DataProvider('untrusted')]
    public function testItRefusesTheRest(string $url): void
    {
        $this->assertFalse($this->policy(['pay.gateway.test', '*.bank.test'])->allows($url));
    }

    public static function untrusted(): array
    {
        return [
            'empty' => [''],
            'plain http' => ['http://pay.gateway.test/x'],
            'foreign host' => ['https://evil.test/x'],
            'lookalike suffix' => ['https://pay.gateway.test.evil.test/x'],
            'wildcard needs a label' => ['https://bank.test/x'],
            'protocol relative' => ['//evil.test/x'],
            'javascript' => ['javascript:alert(1)'],
            'data' => ['data:text/html,<p>x</p>'],
            'userinfo' => ['https://shop.test@evil.test/x'],
            'backslash' => ['https://shop.test\\@evil.test/x'],
            'control characters' => ["https://pay.gateway.test/x\r\nSet-Cookie: a=b"],
            'relative backslash' => ["/\\evil.test"],
        ];
    }
}
