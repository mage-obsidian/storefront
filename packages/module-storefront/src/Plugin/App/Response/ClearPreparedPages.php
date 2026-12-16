<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Plugin\App\Response;

use Magento\Framework\App\Http\Context;
use Magento\Framework\App\Request\Http as HttpRequest;
use Magento\Framework\App\Response\Http as HttpResponse;
use MageObsidian\Storefront\Model\Theme\StoreFrontendTheme;
use MageObsidian\Storefront\ViewModel\SpeculationRules;

class ClearPreparedPages
{
    public const string HEADER = 'Clear-Site-Data';
    public const string DIRECTIVES = '"prefetchCache", "prerenderCache"';

    public function __construct(
        private readonly HttpRequest $request,
        private readonly Context $context,
        private readonly SpeculationRules $speculationRules,
        private readonly StoreFrontendTheme $theme
    ) {
    }

    public function beforeSendVary(HttpResponse $subject): void
    {
        if (!$this->contextChanged() || $this->isPubliclyCacheable($subject)) {
            return;
        }

        if (!$this->speculationRules->isEnabled() || !$this->theme->isObsidian()) {
            return;
        }

        $subject->setHeader(self::HEADER, self::DIRECTIVES, true);
    }

    private function contextChanged(): bool
    {
        $received = (string)$this->request->getCookie(HttpResponse::COOKIE_VARY_STRING, '');
        $current = (string)$this->context->getVaryString();

        return $received !== $current;
    }

    private function isPubliclyCacheable(HttpResponse $response): bool
    {
        $cacheControl = $response->getHeader('Cache-Control');

        return $cacheControl !== false
            && str_contains(strtolower($cacheControl->getFieldValue()), 'public');
    }
}
