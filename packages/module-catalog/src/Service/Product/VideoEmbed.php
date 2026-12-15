<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Service\Product;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Store\Model\ScopeInterface;

class VideoEmbed
{
    public const string SHOW_RELATED_PATH = 'catalog/product_video/show_related';
    public const string AUTO_RESTART_PATH = 'catalog/product_video/video_auto_restart';

    public const string YOUTUBE_PLAYER_HOST = 'www.youtube-nocookie.com';
    public const string VIMEO_PLAYER_HOST = 'player.vimeo.com';

    private const array YOUTUBE_HOSTS = [
        'youtube.com',
        'www.youtube.com',
        'm.youtube.com',
        'youtu.be',
        'youtube-nocookie.com',
        'www.youtube-nocookie.com',
    ];
    private const array VIMEO_HOSTS = ['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'];
    private const string YOUTUBE_ID = '/^[A-Za-z0-9_-]{11}$/';
    private const string VIMEO_HASH = '/^[a-f0-9]+$/';

    public function __construct(private readonly ScopeConfigInterface $scopeConfig)
    {
    }

    public function resolve(string $address): ?array
    {
        $parts = parse_url(trim($address));
        $scheme = strtolower((string)($parts['scheme'] ?? ''));
        $host = strtolower((string)($parts['host'] ?? ''));
        if (!in_array($scheme, ['http', 'https'], true) || $host === '') {
            return null;
        }

        if (in_array($host, self::YOUTUBE_HOSTS, true)) {
            return $this->youtube($host, (string)($parts['path'] ?? ''), (string)($parts['query'] ?? ''));
        }
        if (in_array($host, self::VIMEO_HOSTS, true)) {
            return $this->vimeo((string)($parts['path'] ?? ''), (string)($parts['query'] ?? ''));
        }

        return null;
    }

    private function youtube(string $host, string $path, string $query): ?array
    {
        $identifier = '';
        if ($host === 'youtu.be') {
            $identifier = trim($path, '/');
        } elseif (preg_match('#^/(?:embed|shorts|live)/([^/?]+)#', $path, $match) === 1) {
            $identifier = $match[1];
        } elseif ($path === '/watch') {
            parse_str($query, $arguments);
            $identifier = is_string($arguments['v'] ?? null) ? $arguments['v'] : '';
        }

        if (preg_match(self::YOUTUBE_ID, $identifier) !== 1) {
            return null;
        }

        return [
            'provider' => 'youtube',
            'embed' => 'https://' . self::YOUTUBE_PLAYER_HOST . '/embed/' . $identifier
                . '?autoplay=1&rel=' . ($this->flag(self::SHOW_RELATED_PATH) ? '1' : '0')
                . ($this->flag(self::AUTO_RESTART_PATH) ? '&loop=1&playlist=' . $identifier : ''),
            'watch' => 'https://www.youtube.com/watch?v=' . $identifier,
        ];
    }

    private function vimeo(string $path, string $query): ?array
    {
        if (preg_match('#^/(?:video/)?(\d+)(?:/([a-f0-9]+))?/?$#', $path, $match) !== 1) {
            return null;
        }

        $hash = $match[2] ?? $this->queryHash($query);

        return [
            'provider' => 'vimeo',
            'embed' => 'https://' . self::VIMEO_PLAYER_HOST . '/video/' . $match[1] . '?autoplay=1'
                . ($hash === '' ? '' : '&h=' . $hash)
                . ($this->flag(self::AUTO_RESTART_PATH) ? '&loop=1' : ''),
            'watch' => 'https://vimeo.com/' . $match[1] . ($hash === '' ? '' : '/' . $hash),
        ];
    }

    private function queryHash(string $query): string
    {
        parse_str($query, $arguments);
        $hash = $arguments['h'] ?? '';

        return is_string($hash) && preg_match(self::VIMEO_HASH, $hash) === 1 ? $hash : '';
    }

    private function flag(string $path): bool
    {
        return (bool)$this->scopeConfig->isSetFlag($path, ScopeInterface::SCOPE_STORE);
    }
}
