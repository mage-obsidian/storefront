<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Model;

use Magento\Checkout\Model\Session as CheckoutSession;
use MageObsidian\Checkout\Model\PlaceRedirect;
use PHPUnit\Framework\TestCase;

/**
 * The session forwards every setter to its storage through __call, so the double
 * answers setData(SESSION_KEY, ...) and getData($key, $clear) the way the platform
 * does: a write under any other accessor name never reaches the read.
 */
class PlaceRedirectTest extends TestCase
{
    /**
     * @param array<string, mixed> $store
     */
    private function sessionOver(array &$store): CheckoutSession
    {
        $session = $this->createMock(CheckoutSession::class);
        $session->method('__call')->willReturnCallback(
            static function (string $method, array $args) use (&$store, $session) {
                if ($method === 'setData') {
                    $store[$args[0]] = $args[1] ?? null;
                }

                return $session;
            }
        );
        $session->method('getData')->willReturnCallback(
            static function (string $key = '', bool $clear = false) use (&$store) {
                $value = $store[$key] ?? null;
                if ($clear) {
                    unset($store[$key]);
                }
                return $value;
            }
        );

        return $session;
    }

    public function testAUrlSurvivesUntilItIsTaken(): void
    {
        $store = [];
        $redirect = new PlaceRedirect($this->sessionOver($store));
        $redirect->remember('https://gateway.test/pay/abc');

        $this->assertSame('https://gateway.test/pay/abc', $redirect->take());
    }

    public function testTakingItClearsIt(): void
    {
        $store = [];
        $redirect = new PlaceRedirect($this->sessionOver($store));
        $redirect->remember('https://gateway.test/pay/abc');
        $redirect->take();

        $this->assertSame('', $redirect->take());
    }

    public function testTheUrlIsStoredUnderTheSessionKeyThroughSetData(): void
    {
        $session = $this->createMock(CheckoutSession::class);
        $session->expects($this->once())
            ->method('__call')
            ->with('setData', [PlaceRedirect::SESSION_KEY, 'https://gateway.test/pay/abc'])
            ->willReturnSelf();

        (new PlaceRedirect($session))->remember('  https://gateway.test/pay/abc ');
    }

    public function testAnEmptyUrlStoresNullThroughSetData(): void
    {
        $session = $this->createMock(CheckoutSession::class);
        $session->expects($this->once())
            ->method('__call')
            ->with('setData', [PlaceRedirect::SESSION_KEY, null])
            ->willReturnSelf();

        (new PlaceRedirect($session))->remember('   ');
    }

    public function testAMethodThatWantsNoRedirectLeavesNothingBehind(): void
    {
        $store = [PlaceRedirect::SESSION_KEY => 'https://gateway.test/stale'];
        $redirect = new PlaceRedirect($this->sessionOver($store));
        $redirect->remember('   ');

        $this->assertSame('', $redirect->take());
    }

    public function testAPostFormSurvivesUntilItIsTaken(): void
    {
        $store = [];
        $redirect = new PlaceRedirect($this->sessionOver($store));
        $redirect->rememberPost('https://gateway.test/pay', ['token' => 'abc', 'amount' => 12]);

        $this->assertTrue($redirect->hasPost());
        $this->assertSame(
            ['action' => 'https://gateway.test/pay', 'fields' => ['token' => 'abc', 'amount' => '12']],
            $redirect->takePost()
        );
        $this->assertFalse($redirect->hasPost());
        $this->assertNull($redirect->takePost());
    }

    public function testAnEmptyPostActionClearsTheForm(): void
    {
        $store = [PlaceRedirect::POST_SESSION_KEY => ['action' => 'https://gateway.test/stale', 'fields' => []]];
        $redirect = new PlaceRedirect($this->sessionOver($store));
        $redirect->rememberPost('  ', []);

        $this->assertFalse($redirect->hasPost());
    }

    public function testPostFieldsWithUnsafeNamesOrStructuredValuesAreDropped(): void
    {
        $store = [];
        $redirect = new PlaceRedirect($this->sessionOver($store));
        $redirect->rememberPost(
            'https://gateway.test/pay',
            ['ok_name' => 'v', 'bad name"' => 'x', 'nested' => ['a'], 'items[0]' => 'y', 'none' => null]
        );

        $this->assertSame(
            ['ok_name' => 'v', 'items[0]' => 'y', 'none' => ''],
            $redirect->takePost()['fields']
        );
    }

    public function testAMalformedStoredFormIsIgnored(): void
    {
        $store = [PlaceRedirect::POST_SESSION_KEY => ['action' => 5]];
        $redirect = new PlaceRedirect($this->sessionOver($store));

        $this->assertNull($redirect->takePost());
    }
}
