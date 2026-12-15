<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Model\Handover;

use Magento\Csp\Api\PolicyCollectorInterface;
use Magento\Csp\Model\Policy\FetchPolicy;
use Magento\Framework\UrlInterface;
use Throwable;

class FormActionPolicy
{
    public const string DIRECTIVE = 'form-action';

    public function __construct(
        private readonly PolicyCollectorInterface $collector,
        private readonly UrlInterface $urlBuilder
    ) {
    }

    public function allows(string $action): bool
    {
        $action = trim($action);
        if ($action === '' || preg_match('/[\x00-\x20\x7f\\\\]/', $action) === 1) {
            return false;
        }

        if (str_starts_with($action, '/')) {
            if (str_starts_with($action, '//')) {
                return false;
            }
            $policy = $this->policy();

            return $policy === null || (!$policy->isNoneAllowed() && $policy->isSelfAllowed());
        }

        $parts = parse_url($action);
        if ($parts === false
            || strtolower((string)($parts['scheme'] ?? '')) !== 'https'
            || ($parts['host'] ?? '') === ''
            || isset($parts['user'])
            || isset($parts['pass'])
        ) {
            return false;
        }

        $host = strtolower($parts['host']);
        $port = isset($parts['port']) ? (int)$parts['port'] : 443;
        $policy = $this->policy();
        $sameOrigin = $this->isOwnOrigin($host, $port);

        if ($policy === null) {
            return $sameOrigin;
        }
        if ($policy->isNoneAllowed()) {
            return false;
        }
        if ($policy->isSelfAllowed() && $sameOrigin) {
            return true;
        }
        if (in_array('https', array_map('strtolower', $policy->getSchemeSources()), true)) {
            return true;
        }

        foreach ($policy->getHostSources() as $source) {
            if ($this->matches((string)$source, $host, $port)) {
                return true;
            }
        }

        return false;
    }

    private function policy(): ?FetchPolicy
    {
        try {
            foreach ($this->collector->collect() as $policy) {
                if ($policy instanceof FetchPolicy && $policy->getId() === self::DIRECTIVE) {
                    return $policy;
                }
            }
        } catch (Throwable) {
            return null;
        }

        return null;
    }

    private function matches(string $source, string $host, int $port): bool
    {
        $source = strtolower(trim($source));
        if ($source === '*') {
            return true;
        }
        if (str_starts_with($source, 'http://')) {
            return false;
        }
        $source = (string)preg_replace('#^https://#', '', $source);
        $source = rtrim((string)preg_replace('#/.*$#', '', $source), '/');

        $sourcePort = 443;
        $allPorts = false;
        if (preg_match('/^(.*):(\d+|\*)$/', $source, $match) === 1) {
            $source = $match[1];
            $allPorts = $match[2] === '*';
            $sourcePort = $allPorts ? 443 : (int)$match[2];
        }
        if (!$allPorts && $sourcePort !== $port) {
            return false;
        }

        if (str_starts_with($source, '*.')) {
            return str_ends_with($host, substr($source, 1)) && strlen($host) > strlen($source) - 1;
        }

        return $source === $host;
    }

    private function isOwnOrigin(string $host, int $port): bool
    {
        try {
            $base = parse_url((string)$this->urlBuilder->getBaseUrl());
        } catch (Throwable) {
            return false;
        }
        if ($base === false || strtolower((string)($base['scheme'] ?? '')) !== 'https') {
            return false;
        }

        return strtolower((string)($base['host'] ?? '')) === $host && (int)($base['port'] ?? 443) === $port;
    }
}
