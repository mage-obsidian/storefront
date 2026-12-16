<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Setup\Patch\Data;

use Magento\Framework\Setup\Patch\DataPatchInterface;
use MageObsidian\Storefront\Model\Setup\LegacyHeaderModeRestorer;

class PreserveLegacyHeaderMode implements DataPatchInterface
{
    public function __construct(private readonly LegacyHeaderModeRestorer $restorer)
    {
    }

    public static function getDependencies(): array
    {
        return [];
    }

    public function getAliases(): array
    {
        return [];
    }

    public function apply(): self
    {
        $this->restorer->restore();

        return $this;
    }
}
