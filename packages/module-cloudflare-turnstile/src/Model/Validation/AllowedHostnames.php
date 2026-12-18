<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Model\Validation;

use Magento\Framework\UrlInterface;
use Throwable;

class AllowedHostnames
{
    public function __construct(private readonly UrlInterface $urlBuilder)
    {
    }

    public function get(): array
    {
        try {
            $urls = [
                $this->urlBuilder->getBaseUrl(['_type' => UrlInterface::URL_TYPE_WEB, '_secure' => false]),
                $this->urlBuilder->getBaseUrl(['_type' => UrlInterface::URL_TYPE_WEB, '_secure' => true]),
            ];
        } catch (Throwable) {
            return [];
        }

        $hosts = [];
        foreach ($urls as $url) {
            $host = parse_url((string)$url, PHP_URL_HOST);
            if (is_string($host) && $host !== '') {
                $hosts[strtolower($host)] = true;
            }
        }

        return array_keys($hosts);
    }
}
