<?php
/**
 * This file is part of the MageObsidian - Customer project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Customer\Test\Unit\ViewModel;

use Magento\Customer\Api\Data\CustomerInterface;
use Magento\Customer\Helper\Session\CurrentCustomer;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\App\ScopeResolverInterface;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\Locale\ResolverInterface;
use Magento\Framework\Stdlib\DateTime\Intl\DateFormatterFactory;
use Magento\Framework\Stdlib\DateTime\Timezone;
use Magento\Framework\Stdlib\DateTime\TimezoneInterface;
use MageObsidian\Customer\ViewModel\AccountSummary;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * The rail greets the signed-in customer. What matters here is the monogram
 * fallback chain and that a session without a customer degrades to blanks
 * instead of blowing up the whole account area.
 */
class AccountSummaryTest extends TestCase
{
    protected function setUp(): void
    {
        if (!interface_exists(CustomerInterface::class)) {
            $this->markTestSkipped('Magento framework is not available in this runtime.');
        }
    }

    private function buildViewModel(
        ?CustomerInterface $customer,
        string $configTimezone = 'UTC',
        string $locale = 'en_US'
    ): AccountSummary {
        $currentCustomer = $this->createMock(CurrentCustomer::class);
        if ($customer === null) {
            $currentCustomer->method('getCustomer')
                ->willThrowException(new NoSuchEntityException(__('No customer.')));
        } else {
            $currentCustomer->method('getCustomer')->willReturn($customer);
        }

        $timezone = $this->createMock(TimezoneInterface::class);
        $timezone->method('getConfigTimezone')->willReturn($configTimezone);

        $localeResolver = $this->createMock(ResolverInterface::class);
        $localeResolver->method('getLocale')->willReturn($locale);

        return new AccountSummary($currentCustomer, $timezone, $localeResolver);
    }

    private function customer(
        string $firstname = 'Jean',
        string $lastname = 'Juarez',
        string $email = 'jean@example.com',
        string $createdAt = '2024-03-01 10:00:00',
        array $addresses = []
    ): CustomerInterface {
        $customer = $this->createMock(CustomerInterface::class);
        $customer->method('getFirstname')->willReturn($firstname);
        $customer->method('getLastname')->willReturn($lastname);
        $customer->method('getEmail')->willReturn($email);
        $customer->method('getCreatedAt')->willReturn($createdAt);
        $customer->method('getAddresses')->willReturn($addresses);

        return $customer;
    }

    public function testReturnsTheFullName(): void
    {
        $this->assertSame('Jean Juarez', $this->buildViewModel($this->customer())->getName());
    }

    public function testBuildsTheMonogramFromBothNames(): void
    {
        $this->assertSame('JJ', $this->buildViewModel($this->customer())->getInitials());
    }

    public function testFallsBackToTheEmailForTheMonogramWhenNoNameIsOnFile(): void
    {
        $summary = $this->buildViewModel($this->customer('', '', 'zoe@example.com'));

        $this->assertSame('Z', $summary->getInitials());
    }

    public function testUsesASingleInitialWhenOnlyOneNameIsOnFile(): void
    {
        $summary = $this->buildViewModel($this->customer('Jean', ''));

        $this->assertSame('J', $summary->getInitials());
    }

    public function testCountsTheAddressesOnFile(): void
    {
        $summary = $this->buildViewModel($this->customer(addresses: ['a', 'b', 'c']));

        $this->assertSame(3, $summary->getAddressCount());
    }

    public function testReturnsTheSignUpYear(): void
    {
        $summary = $this->buildViewModel($this->customer(createdAt: '2024-03-01 10:00:00'));

        $this->assertSame('2024', $summary->getMemberSinceYear());
    }

    public function testParsesStoredUtcInEsClWithoutShiftingYearTo2034(): void
    {
        $currentCustomer = $this->createMock(CurrentCustomer::class);
        $currentCustomer->method('getCustomer')
            ->willReturn($this->customer(createdAt: '2026-08-15 14:30:00'));

        $scopeResolver = $this->createStub(ScopeResolverInterface::class);
        $localeResolver = $this->createStub(ResolverInterface::class);
        $localeResolver->method('getLocale')->willReturn('es_CL');

        $scopeConfig = $this->createStub(ScopeConfigInterface::class);
        $scopeConfig->method('getValue')->willReturn('America/Santiago');

        $timezone = new Timezone(
            $scopeResolver,
            $localeResolver,
            new \Magento\Framework\Stdlib\DateTime(),
            $scopeConfig,
            'store',
            'UTC',
            new DateFormatterFactory()
        );

        $summary = new AccountSummary($currentCustomer, $timezone, $localeResolver);

        $this->assertSame('2026', $summary->getMemberSinceYear());
        $this->assertNotSame('2034', $summary->getMemberSinceYear());
        $formatted = $summary->formatMemberSince();
        $this->assertStringContainsString('2026', $formatted);
        $this->assertStringNotContainsString('2034', $formatted);
    }

    public function testConvertsUtcNewYearsBoundaryToActiveStoreTimezone(): void
    {
        $summary = $this->buildViewModel(
            $this->customer(createdAt: '2026-01-01 01:30:00'),
            'America/Santiago',
            'es_CL'
        );

        $this->assertSame('2025', $summary->getMemberSinceYear());
        $this->assertStringContainsString('2025', $summary->formatMemberSince());
    }

    public function testAcceptsMicrosecondsAndDateOnlyStoredValues(): void
    {
        $micro = $this->buildViewModel(
            $this->customer(createdAt: '2026-08-15 14:30:00.123456'),
            'America/Santiago',
            'es_CL'
        );
        $dateOnly = $this->buildViewModel(
            $this->customer(createdAt: '2026-08-15'),
            'UTC',
            'es_CL'
        );

        $this->assertSame('2026', $micro->getMemberSinceYear());
        $this->assertSame('2026', $dateOnly->getMemberSinceYear());
    }

    public static function invalidStoredDates(): array
    {
        return [
            'empty' => [''],
            'whitespace' => ['   '],
            'garbage' => ['not-a-date'],
            'impossible calendar day' => ['2026-02-31 10:00:00'],
            'locale formatted string' => ['15-08-2026 14:30:00'],
            'trailing garbage' => ['2026-08-15 14:30:00 extra'],
        ];
    }

    #[DataProvider('invalidStoredDates')]
    public function testReturnsEmptyStringsForInvalidStoredDates(string $raw): void
    {
        $summary = $this->buildViewModel(
            $this->customer(createdAt: $raw),
            'America/Santiago',
            'es_CL'
        );

        $this->assertSame('', $summary->getMemberSinceYear());
        $this->assertSame('', $summary->formatMemberSince());
    }

    public function testDegradesToBlanksWhenThereIsNoCustomer(): void
    {
        $summary = $this->buildViewModel(null);

        $this->assertSame('', $summary->getName());
        $this->assertSame('', $summary->getEmail());
        $this->assertSame('', $summary->getInitials());
        $this->assertSame('', $summary->getMemberSince());
        $this->assertSame('', $summary->getMemberSinceYear());
        $this->assertSame(0, $summary->getAddressCount());
    }
}
