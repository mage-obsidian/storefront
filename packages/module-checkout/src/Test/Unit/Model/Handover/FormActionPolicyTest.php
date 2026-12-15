<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\Model\Handover;

use Magento\Csp\Api\PolicyCollectorInterface;
use Magento\Csp\Model\Policy\FetchPolicy;
use Magento\Framework\UrlInterface;
use MageObsidian\Checkout\Model\Handover\FormActionPolicy;
use PHPUnit\Framework\TestCase;

class FormActionPolicyTest extends TestCase
{
    private function policy(array $policies): FormActionPolicy
    {
        $collector = $this->createStub(PolicyCollectorInterface::class);
        $collector->method('collect')->willReturn($policies);
        $urlBuilder = $this->createStub(UrlInterface::class);
        $urlBuilder->method('getBaseUrl')->willReturn('https://shop.test/');

        return new FormActionPolicy($collector, $urlBuilder);
    }

    private function formAction(
        array $hosts = [],
        bool $self = true,
        bool $none = false,
        array $schemes = []
    ): FetchPolicy {
        return new FetchPolicy('form-action', $none, $hosts, $schemes, $self);
    }

    public function testTheStoreItselfIsAllowedWhenSelfIsDeclared(): void
    {
        $this->assertTrue($this->policy([$this->formAction()])->allows('https://shop.test/pay'));
    }

    public function testARootRelativePathIsAllowedWhenSelfIsDeclared(): void
    {
        $this->assertTrue($this->policy([$this->formAction()])->allows('/checkout/cart/?stood-in-for-a-gateway=post'));
        $this->assertFalse($this->policy([$this->formAction([], false, true)])->allows('/checkout/cart/'));
        $this->assertFalse($this->policy([$this->formAction([], false, false)])->allows('/checkout/cart/'));
        $this->assertFalse($this->policy([$this->formAction()])->allows('//evil.test/pay'));
    }

    public function testADeclaredHostIsAllowed(): void
    {
        $policy = $this->policy([$this->formAction(['pay.gateway.test'])]);

        $this->assertTrue($policy->allows('https://pay.gateway.test/hosted'));
    }

    public function testAHostWithASchemeInTheSourceIsAllowed(): void
    {
        $policy = $this->policy([$this->formAction(['https://pay.gateway.test'], false)]);

        $this->assertTrue($policy->allows('https://pay.gateway.test/hosted'));
    }

    public function testAWildcardHostCoversItsSubdomainsOnly(): void
    {
        $policy = $this->policy([$this->formAction(['*.gateway.test'], false)]);

        $this->assertTrue($policy->allows('https://pay.gateway.test/x'));
        $this->assertFalse($policy->allows('https://gateway.test/x'));
        $this->assertFalse($policy->allows('https://pay.gateway.test.evil.test/x'));
    }

    public function testAnUndeclaredHostIsRefused(): void
    {
        $policy = $this->policy([$this->formAction(['pay.gateway.test'])]);

        $this->assertFalse($policy->allows('https://evil.test/hosted'));
    }

    public function testASourcePortHasToMatch(): void
    {
        $policy = $this->policy([$this->formAction(['pay.gateway.test:8443'], false)]);

        $this->assertTrue($policy->allows('https://pay.gateway.test:8443/x'));
        $this->assertFalse($policy->allows('https://pay.gateway.test/x'));
    }

    public function testNoneRefusesEverything(): void
    {
        $this->assertFalse($this->policy([$this->formAction([], false, true)])->allows('https://shop.test/pay'));
    }

    public function testAnHttpSourceNeverAllowsAnHttpsAction(): void
    {
        $policy = $this->policy([$this->formAction(['http://pay.gateway.test'], false)]);

        $this->assertFalse($policy->allows('https://pay.gateway.test/x'));
    }

    public function testAPlainHttpActionIsRefusedEvenWhenTheHostIsDeclared(): void
    {
        $policy = $this->policy([$this->formAction(['pay.gateway.test'])]);

        $this->assertFalse($policy->allows('http://pay.gateway.test/x'));
    }

    public function testTheHttpsSchemeSourceAllowsAnyHttpsHost(): void
    {
        $policy = $this->policy([$this->formAction([], false, false, ['https'])]);

        $this->assertTrue($policy->allows('https://anything.test/x'));
    }

    public function testWithoutAFormActionDirectiveOnlyTheStoreItselfIsAllowed(): void
    {
        $policy = $this->policy([new FetchPolicy('script-src', false, ['pay.gateway.test'])]);

        $this->assertTrue($policy->allows('https://shop.test/pay'));
        $this->assertFalse($policy->allows('https://pay.gateway.test/x'));
    }

    public function testAFailingCollectorFallsBackToTheStoreItself(): void
    {
        $collector = $this->createStub(PolicyCollectorInterface::class);
        $collector->method('collect')->willThrowException(new \RuntimeException('boom'));
        $urlBuilder = $this->createStub(UrlInterface::class);
        $urlBuilder->method('getBaseUrl')->willReturn('https://shop.test/');
        $policy = new FormActionPolicy($collector, $urlBuilder);

        $this->assertTrue($policy->allows('https://shop.test/pay'));
        $this->assertFalse($policy->allows('https://pay.gateway.test/x'));
    }

    public function testUserinfoAndOddSchemesAreRefused(): void
    {
        $policy = $this->policy([$this->formAction(['pay.gateway.test'])]);

        $this->assertFalse($policy->allows('https://shop.test@pay.gateway.test/x'));
        $this->assertFalse($policy->allows('javascript:alert(1)'));
        $this->assertFalse($policy->allows(''));
    }
}
