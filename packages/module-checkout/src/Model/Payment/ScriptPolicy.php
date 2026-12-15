<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Model\Payment;

class ScriptPolicy
{
    private const string INTEGRITY = '/^(sha256-[A-Za-z0-9+\/]{43}=|sha384-[A-Za-z0-9+\/]{64}|sha512-[A-Za-z0-9+\/]{86}==)$/';

    private array $origins;

    public function __construct(array $allowedOrigins = [])
    {
        $this->origins = array_values(array_filter(array_map(
            static fn (mixed $origin): string => strtolower(rtrim(trim((string)$origin), '/')),
            $allowedOrigins
        )));
    }

    public function normalize(array $scripts): ?array
    {
        $accepted = [];

        foreach ($scripts as $script) {
            $entry = is_array($script) ? $this->entry($script) : null;
            $required = is_array($script) && ($script['required'] ?? false) === true;
            if ($entry !== null) {
                $accepted[] = $entry;
            } elseif ($required) {
                return null;
            }
        }

        return $accepted;
    }

    private function entry(array $script): ?array
    {
        $src = trim((string)($script['src'] ?? ''));
        if (!$this->isAllowedSource($src)) {
            return null;
        }

        $integrity = trim((string)($script['integrity'] ?? ''));
        $reason = trim((string)($script['reason'] ?? ''));
        $entry = ['src' => $src, 'required' => ($script['required'] ?? false) === true];

        if ($integrity !== '' && $this->isValidIntegrity($integrity)) {
            $entry['integrity'] = $integrity;

            return $entry;
        }
        if ($integrity === '' && $reason !== '') {
            $entry['reason'] = $reason;

            return $entry;
        }

        return null;
    }

    private function isAllowedSource(string $src): bool
    {
        $parts = parse_url($src);
        if ($parts === false || ($parts['scheme'] ?? '') !== 'https' || ($parts['host'] ?? '') === '') {
            return false;
        }
        if (isset($parts['user']) || isset($parts['pass'])) {
            return false;
        }

        $origin = 'https://' . strtolower($parts['host']) . (isset($parts['port']) ? ':' . $parts['port'] : '');

        return in_array($origin, $this->origins, true);
    }

    private function isValidIntegrity(string $integrity): bool
    {
        $hashes = preg_split('/\s+/', $integrity) ?: [];

        foreach ($hashes as $hash) {
            if (preg_match(self::INTEGRITY, $hash) !== 1) {
                return false;
            }
        }

        return $hashes !== [];
    }
}
