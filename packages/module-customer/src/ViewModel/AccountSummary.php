<?php
/**
 * This file is part of the MageObsidian - Customer project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

namespace MageObsidian\Customer\ViewModel;

use DateTimeImmutable;
use DateTimeZone;
use IntlDateFormatter;
use Magento\Customer\Api\Data\CustomerInterface;
use Magento\Customer\Helper\Session\CurrentCustomer;
use Magento\Framework\App\ObjectManager;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\Locale\ResolverInterface;
use Magento\Framework\Stdlib\DateTime\TimezoneInterface;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\Store\Model\ScopeInterface;
use Throwable;

/**
 * Who the account rail is greeting.
 *
 * Reading the customer server-side is only safe because every account content
 * block is declared cacheable="false"; a cacheable page would have to take this
 * from the client-side `customer` section instead, the way the header island does.
 */
class AccountSummary implements ArgumentInterface
{
    private const array STORED_UTC_FORMATS = [
        '!Y-m-d H:i:s',
        '!Y-m-d H:i:s.u',
        '!Y-m-d\TH:i:s\Z',
        '!Y-m-d\TH:i:s.u\Z',
        '!Y-m-d',
    ];

    private const array STORED_OFFSET_FORMATS = [
        '!Y-m-d\TH:i:sP',
        '!Y-m-d\TH:i:s.uP',
    ];

    public function __construct(
        private readonly CurrentCustomer $currentCustomer,
        private readonly TimezoneInterface $timezone,
        private readonly ?ResolverInterface $localeResolver = null
    ) {
    }

    public function getName(): string
    {
        $customer = $this->getCustomer();
        if ($customer === null) {
            return '';
        }

        return trim($customer->getFirstname() . ' ' . $customer->getLastname());
    }

    public function getFirstName(): string
    {
        return (string)($this->getCustomer()?->getFirstname() ?? '');
    }

    public function getEmail(): string
    {
        return (string)($this->getCustomer()?->getEmail() ?? '');
    }

    /**
     * Up to two letters for the monogram tile. Falls back to the email so the
     * tile is never an empty box for a customer with no name on file.
     */
    public function getInitials(): string
    {
        $customer = $this->getCustomer();
        if ($customer === null) {
            return '';
        }

        $letters = array_filter([
            mb_substr((string)$customer->getFirstname(), 0, 1),
            mb_substr((string)$customer->getLastname(), 0, 1),
        ], static fn (string $letter): bool => $letter !== '');

        if ($letters === []) {
            $letters = [mb_substr((string)$customer->getEmail(), 0, 1)];
        }

        return mb_strtoupper(implode('', $letters));
    }

    /**
     * Raw creation date, for the template to run through the `date_format` filter
     * — formatting is a presentation choice and belongs in Twig, not here.
     */
    public function getMemberSince(): string
    {
        return (string)($this->getCustomer()?->getCreatedAt() ?? '');
    }

    /**
     * The sign-up year alone, for the dashboard tile. Not derivable in Twig: the
     * `date_format` filter only takes Intl styles (short/medium/long), and a bare
     * substr of the UTC timestamp puts a New Year's Eve sign-up in the wrong year
     * for every store west of Greenwich.
     */
    public function getMemberSinceYear(): string
    {
        $localized = $this->localizedMemberSince();
        if ($localized === null) {
            return '';
        }

        if (class_exists(IntlDateFormatter::class)) {
            $formatter = new IntlDateFormatter(
                $this->storeLocale(),
                IntlDateFormatter::NONE,
                IntlDateFormatter::NONE,
                $localized->getTimezone()->getName(),
                IntlDateFormatter::GREGORIAN,
                'yyyy'
            );
            $formatted = $formatter->format($localized);
            if (is_string($formatted) && $formatted !== '') {
                return $formatted;
            }
        }

        return $localized->format('Y');
    }

    public function formatMemberSince(int $dateType = 2): string
    {
        $localized = $this->localizedMemberSince();
        if ($localized === null) {
            return '';
        }

        if (class_exists(IntlDateFormatter::class)) {
            $formatter = new IntlDateFormatter(
                $this->storeLocale(),
                $dateType,
                IntlDateFormatter::NONE,
                $localized->getTimezone()->getName(),
                IntlDateFormatter::GREGORIAN
            );
            $formatted = $formatter->format($localized);
            if (is_string($formatted) && $formatted !== '') {
                return $formatted;
            }
        }

        return $localized->format('Y-m-d');
    }

    public function getAddressCount(): int
    {
        return count($this->getCustomer()?->getAddresses() ?? []);
    }

    private function localizedMemberSince(): ?DateTimeImmutable
    {
        $parsed = $this->parseStoredUtc($this->getMemberSince());
        if ($parsed === null) {
            return null;
        }

        return $parsed->setTimezone($this->storeTimezone());
    }

    private function parseStoredUtc(string $raw): ?DateTimeImmutable
    {
        $trimmed = trim($raw);
        if ($trimmed === '') {
            return null;
        }

        $utc = new DateTimeZone('UTC');
        foreach (self::STORED_UTC_FORMATS as $format) {
            $parsed = DateTimeImmutable::createFromFormat($format, $trimmed, $utc);
            if ($parsed instanceof DateTimeImmutable && self::hasNoParseErrors()) {
                return $parsed;
            }
        }

        foreach (self::STORED_OFFSET_FORMATS as $format) {
            $parsed = DateTimeImmutable::createFromFormat($format, $trimmed);
            if ($parsed instanceof DateTimeImmutable && self::hasNoParseErrors()) {
                return $parsed;
            }
        }

        return null;
    }

    private static function hasNoParseErrors(): bool
    {
        $errors = DateTimeImmutable::getLastErrors();

        return $errors === false || ($errors['warning_count'] === 0 && $errors['error_count'] === 0);
    }

    private function storeTimezone(): DateTimeZone
    {
        $configured = trim((string)$this->timezone->getConfigTimezone(ScopeInterface::SCOPE_STORE));
        if ($configured !== '') {
            try {
                return new DateTimeZone($configured);
            } catch (Throwable) {
                return new DateTimeZone('UTC');
            }
        }

        return new DateTimeZone('UTC');
    }

    private function storeLocale(): string
    {
        $resolver = $this->resolveLocaleResolver();
        if ($resolver !== null) {
            $locale = trim((string)$resolver->getLocale());
            if ($locale !== '') {
                return $locale;
            }
        }

        return 'en_US';
    }

    private function resolveLocaleResolver(): ?ResolverInterface
    {
        if ($this->localeResolver !== null) {
            return $this->localeResolver;
        }

        try {
            $resolved = ObjectManager::getInstance()->get(ResolverInterface::class);
        } catch (Throwable) {
            return null;
        }

        return $resolved instanceof ResolverInterface ? $resolved : null;
    }

    private function getCustomer(): ?CustomerInterface
    {
        try {
            return $this->currentCustomer->getCustomer();
        } catch (NoSuchEntityException) {
            return null;
        }
    }
}
