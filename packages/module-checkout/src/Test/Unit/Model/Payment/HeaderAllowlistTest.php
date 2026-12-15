<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Model\Payment;

use MageObsidian\Checkout\Model\Payment\HeaderAllowlist;
use PHPUnit\Framework\TestCase;

class HeaderAllowlistTest extends TestCase
{
    public function testAnAllowedHeaderIsKeptWithItsRequestedSpelling(): void
    {
        $allowlist = new HeaderAllowlist(['x-idempotency-key']);

        $this->assertSame(['X-Idempotency-Key'], $allowlist->normalize(['X-Idempotency-Key']));
    }

    public function testAHeaderOutsideTheAllowlistIsDropped(): void
    {
        $allowlist = new HeaderAllowlist(['X-Idempotency-Key']);

        $this->assertSame([], $allowlist->normalize(['X-Anything-Else']));
    }

    public function testDangerousHeadersAreDroppedEvenWhenAllowlisted(): void
    {
        $allowlist = new HeaderAllowlist(['Authorization', 'Cookie', 'Host', 'X-ReCaptcha', 'X-Requested-With']);

        $this->assertSame([], $allowlist->normalize(['Authorization', 'cookie', 'HOST', 'x-recaptcha', 'X-Requested-With']));
    }

    public function testAMalformedNameIsDropped(): void
    {
        $allowlist = new HeaderAllowlist(["X-Bad\r\nInjected", 'X Spaced']);

        $this->assertSame([], $allowlist->normalize(["X-Bad\r\nInjected", 'X Spaced', '']));
    }

    public function testDuplicatesCollapse(): void
    {
        $allowlist = new HeaderAllowlist(['X-Idempotency-Key']);

        $this->assertSame(
            ['X-Idempotency-Key'],
            $allowlist->normalize(['X-Idempotency-Key', 'x-idempotency-key'])
        );
    }

    public function testNothingIsAllowedByDefault(): void
    {
        $this->assertSame([], (new HeaderAllowlist())->normalize(['X-Idempotency-Key']));
    }
}
