<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Model\Payment;

use MageObsidian\Checkout\Model\Payment\ScriptPolicy;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class ScriptPolicyTest extends TestCase
{
    private const string SHA384 = 'sha384-oqVuAfXRKap7fdgcCY5uykM6+R9GqQ8K/uxy9rx7HNQlGYl1kPzQho1wx4JwY8wC';

    private function policy(): ScriptPolicy
    {
        return new ScriptPolicy(['https://js.gateway.test', 'HTTPS://cdn.gateway.test:8443/']);
    }

    public function testAnAllowedOriginWithIntegrityIsAccepted(): void
    {
        $scripts = [['src' => 'https://js.gateway.test/sdk.js', 'integrity' => self::SHA384, 'required' => true]];

        $this->assertSame(
            [['src' => 'https://js.gateway.test/sdk.js', 'required' => true, 'integrity' => self::SHA384]],
            $this->policy()->normalize($scripts)
        );
    }

    public function testAnAllowedOriginWithAReasonInsteadOfIntegrityIsAccepted(): void
    {
        $scripts = [['src' => 'https://js.gateway.test/live.js', 'reason' => 'The provider serves its SDK dynamically']];

        $this->assertSame(
            [['src' => 'https://js.gateway.test/live.js', 'required' => false, 'reason' => 'The provider serves its SDK dynamically']],
            $this->policy()->normalize($scripts)
        );
    }

    public function testTheOriginComparisonIgnoresCaseAndTrailingSlash(): void
    {
        $scripts = [['src' => 'https://cdn.gateway.test:8443/a.js', 'reason' => 'Dynamic SDK']];

        $this->assertCount(1, $this->policy()->normalize($scripts) ?? []);
    }

    #[DataProvider('refusedSources')]
    public function testAnOptionalScriptThatBreaksThePolicyIsDropped(array $script): void
    {
        $this->assertSame([], $this->policy()->normalize([$script + ['required' => false]]));
    }

    #[DataProvider('refusedSources')]
    public function testARequiredScriptThatBreaksThePolicyWithdrawsTheMethod(array $script): void
    {
        $this->assertNull($this->policy()->normalize([$script + ['required' => true]]));
    }

    public static function refusedSources(): array
    {
        return [
            'plain http' => [['src' => 'http://js.gateway.test/sdk.js', 'reason' => 'Dynamic SDK']],
            'foreign origin' => [['src' => 'https://evil.test/sdk.js', 'reason' => 'Dynamic SDK']],
            'other port' => [['src' => 'https://js.gateway.test:444/sdk.js', 'reason' => 'Dynamic SDK']],
            'userinfo' => [['src' => 'https://user:pw@js.gateway.test/sdk.js', 'reason' => 'Dynamic SDK']],
            'no integrity and no reason' => [['src' => 'https://js.gateway.test/sdk.js']],
            'blank reason' => [['src' => 'https://js.gateway.test/sdk.js', 'reason' => '  ']],
            'malformed integrity' => [['src' => 'https://js.gateway.test/sdk.js', 'integrity' => 'md5-abc']],
            'integrity with a reason' => [['src' => 'https://js.gateway.test/sdk.js', 'integrity' => 'nope', 'reason' => 'x']],
            'javascript scheme' => [['src' => 'javascript:alert(1)', 'reason' => 'x']],
            'relative' => [['src' => '/sdk.js', 'reason' => 'x']],
        ];
    }

    public function testAnOptionalFailureDoesNotHideTheOtherScripts(): void
    {
        $scripts = [
            ['src' => 'https://evil.test/a.js', 'reason' => 'x'],
            ['src' => 'https://js.gateway.test/b.js', 'reason' => 'Dynamic SDK'],
        ];

        $this->assertSame(
            [['src' => 'https://js.gateway.test/b.js', 'required' => false, 'reason' => 'Dynamic SDK']],
            $this->policy()->normalize($scripts)
        );
    }

    public function testNothingIsAllowedWithoutDeclaredOrigins(): void
    {
        $scripts = [['src' => 'https://js.gateway.test/sdk.js', 'reason' => 'Dynamic SDK', 'required' => true]];

        $this->assertNull((new ScriptPolicy())->normalize($scripts));
    }

    public function testNoScriptsIsAnEmptyList(): void
    {
        $this->assertSame([], $this->policy()->normalize([]));
    }
}
