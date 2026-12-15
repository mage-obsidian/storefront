<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Image;

class ImageSource
{
    private const array RESERVED_ATTRIBUTES = ['src', 'srcset', 'sizes'];

    private const string WIDTH_DESCRIPTOR = '/^(\d+)w$/';

    private readonly array $candidates;

    private readonly array $attributes;

    public function __construct(
        private readonly string $src,
        array $candidates = [],
        private readonly string $sizes = '',
        array $attributes = []
    ) {
        $this->candidates = self::normalize($candidates);
        $this->attributes = self::sanitize($attributes);
    }

    public static function fromSrcset(string $src, string $srcset, string $sizes = '', array $attributes = []): self
    {
        $candidates = [];
        foreach (explode(',', $srcset) as $entry) {
            $parts = preg_split('/\s+/', trim($entry)) ?: [];
            if (count($parts) !== 2 || preg_match(self::WIDTH_DESCRIPTOR, $parts[1], $match) !== 1) {
                continue;
            }
            $candidates[] = ['url' => $parts[0], 'width' => (int)$match[1]];
        }

        return new self($src, $candidates, $sizes, $attributes);
    }

    public function getSrc(): string
    {
        return $this->src;
    }

    public function getCandidates(): array
    {
        return $this->candidates;
    }

    public function getSizes(): string
    {
        return $this->sizes;
    }

    public function getAttributes(): array
    {
        return $this->attributes;
    }

    public function getSrcset(): string
    {
        return implode(', ', array_map(
            static fn (array $candidate): string => $candidate['url'] . ' ' . $candidate['width'] . 'w',
            $this->candidates
        ));
    }

    public function withSrc(string $src): self
    {
        return new self($src, $this->candidates, $this->sizes, $this->attributes);
    }

    public function withCandidates(array $candidates): self
    {
        return new self($this->src, $candidates, $this->sizes, $this->attributes);
    }

    public function withSizes(string $sizes): self
    {
        return new self($this->src, $this->candidates, $sizes, $this->attributes);
    }

    public function withAttributes(array $attributes): self
    {
        return new self($this->src, $this->candidates, $this->sizes, $attributes + $this->attributes);
    }

    private static function normalize(array $candidates): array
    {
        $byWidth = [];
        foreach ($candidates as $candidate) {
            $url = is_string($candidate['url'] ?? null) ? trim($candidate['url']) : '';
            $width = $candidate['width'] ?? null;
            if ($url === '' || !is_int($width) || $width <= 0 || isset($byWidth[$width])) {
                continue;
            }
            $byWidth[$width] = ['url' => $url, 'width' => $width];
        }
        ksort($byWidth);

        return array_values($byWidth);
    }

    private static function sanitize(array $attributes): array
    {
        $clean = [];
        foreach ($attributes as $name => $value) {
            if (!is_string($name) || in_array(strtolower($name), self::RESERVED_ATTRIBUTES, true)) {
                continue;
            }
            if (is_scalar($value) || $value === null) {
                $clean[$name] = (string)$value;
            }
        }

        return $clean;
    }
}
