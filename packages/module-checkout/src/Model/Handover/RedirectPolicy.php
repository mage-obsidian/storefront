<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Model\Handover;

use Magento\Framework\UrlInterface;
use Throwable;

class RedirectPolicy
{
    private array $allowedHosts;

    public function __construct(
        private readonly UrlInterface $urlBuilder,
        array $allowedHosts = []
    ) {
        $this->allowedHosts = array_values(array_filter(array_map(
            static fn (mixed $host): string => strtolower(trim((string)$host)),
            $allowedHosts
        )));
    }

    public function allows(string $url): bool
    {
        $url = trim($url);
        if ($url === '' || preg_match('/[\x00-\x20\x7f\\\\]/', $url) === 1) {
            return false;
        }
        if (str_starts_with($url, '/')) {
            return !str_starts_with($url, '//');
        }

        $parts = parse_url($url);
        if ($parts === false || strtolower((string)($parts['scheme'] ?? '')) !== 'https') {
            return false;
        }
        $host = strtolower((string)($parts['host'] ?? ''));
        if ($host === '' || isset($parts['user']) || isset($parts['pass'])) {
            return false;
        }

        return $host === $this->ownHost() || $this->isAllowedHost($host);
    }

    private function isAllowedHost(string $host): bool
    {
        foreach ($this->allowedHosts as $allowed) {
            if ($allowed === $host) {
                return true;
            }
            if (str_starts_with($allowed, '*.') && str_ends_with($host, substr($allowed, 1))) {
                return true;
            }
        }

        return false;
    }

    private function ownHost(): string
    {
        try {
            return strtolower((string)parse_url((string)$this->urlBuilder->getBaseUrl(), PHP_URL_HOST));
        } catch (Throwable) {
            return '';
        }
    }
}
