<?php
/**
 * This file is part of the MageObsidian - Search project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Search\Api\Fragment;

use Magento\Framework\App\RequestInterface;

interface SectionGateInterface
{
    public function isAllowed(string $sectionName, RequestInterface $request): bool;
}
