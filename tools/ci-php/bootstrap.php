<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */

declare(strict_types=1);

use MageObsidian\Monorepo\PackageTestLoader;

$loader = require __DIR__ . '/vendor/autoload.php';
require dirname(__DIR__) . '/src/PackageTestLoader.php';

$storefrontRoot = dirname(__DIR__, 2);
$frameworkEnv = getenv('MAGE_OBSIDIAN_FRAMEWORK_DIR');
$frameworkRoot = PackageTestLoader::resolveFrameworkRoot(
    $storefrontRoot,
    $frameworkEnv === false ? null : $frameworkEnv,
);

PackageTestLoader::registerPackages($loader, $storefrontRoot);
PackageTestLoader::registerPackages($loader, $frameworkRoot);
PackageTestLoader::registerFactoryAutoloader();
