<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\Image;

use MageObsidian\Storefront\Api\ImageSourceDecoratorInterface;
use Throwable;

class ImageSourceDecoratorPool implements ImageSourceDecoratorInterface
{
    public function __construct(private readonly array $decorators = [])
    {
    }

    public function decorate(ImageSource $source): ImageSource
    {
        foreach ($this->decorators as $decorator) {
            if (!$decorator instanceof ImageSourceDecoratorInterface) {
                continue;
            }
            try {
                $source = $decorator->decorate($source);
            } catch (Throwable) {
                continue;
            }
        }

        return $source;
    }
}
