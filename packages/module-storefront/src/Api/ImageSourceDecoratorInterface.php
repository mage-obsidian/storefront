<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Api;

use MageObsidian\Storefront\Model\Image\ImageSource;

interface ImageSourceDecoratorInterface
{
    public function decorate(ImageSource $source): ImageSource;
}
