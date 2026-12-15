<?php
/**
 * This file is part of the MageObsidian - Search project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Search\Model\Fragment;

use Magento\Framework\App\RequestInterface;
use MageObsidian\Search\Api\Fragment\SectionGateInterface;
use MageObsidian\Search\Exception\FragmentUnavailableException;

class SectionPool
{
    public function __construct(
        private readonly array $sections = [],
        private readonly array $gates = []
    ) {
    }

    public function isServable(string $actionName, ?RequestInterface $request = null): bool
    {
        $configured = $this->configured($actionName);

        return $request === null
            ? $configured !== []
            : $this->allowed($configured, $request) !== [];
    }

    public function get(string $actionName, ?RequestInterface $request = null): array
    {
        $sections = $this->configured($actionName);
        if ($sections === []) {
            throw new FragmentUnavailableException(
                __('No listing fragment sections are configured for "%1".', $actionName)
            );
        }

        return $request === null ? $sections : $this->allowed($sections, $request);
    }

    private function allowed(array $sections, RequestInterface $request): array
    {
        return array_filter(
            $sections,
            fn (string $blockName, string $section): bool => $this->sectionAllowed($section, $request),
            ARRAY_FILTER_USE_BOTH
        );
    }

    private function sectionAllowed(string $section, RequestInterface $request): bool
    {
        foreach (array_filter($this->gates) as $gate) {
            if (!$gate->isAllowed($section, $request)) {
                return false;
            }
        }

        return true;
    }

    private function configured(string $actionName): array
    {
        return array_filter($this->sections[$actionName] ?? []);
    }
}
