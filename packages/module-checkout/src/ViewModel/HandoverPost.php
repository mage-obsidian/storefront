<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\ViewModel;

use Magento\Framework\View\Element\Block\ArgumentInterface;

class HandoverPost implements ArgumentInterface
{
    private string $action = '';

    private array $fields = [];

    public function fill(string $action, array $fields): void
    {
        $this->action = $action;
        $this->fields = $fields;
    }

    public function getAction(): string
    {
        return $this->action;
    }

    public function getFields(): array
    {
        return $this->fields;
    }
}
