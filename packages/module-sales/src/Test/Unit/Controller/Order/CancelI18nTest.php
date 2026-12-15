<?php
/**
 * This file is part of the MageObsidian - Sales project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Sales\Test\Unit\Controller\Order;

use PHPUnit\Framework\TestCase;

final class CancelI18nTest extends TestCase
{
    private const array MODULE_OWNED_PHRASES = [
        'Choose a reason to cancel this order.',
        'Sign in to cancel this order.',
        'This order cannot be found.',
        'Unable to cancel the order.',
    ];

    public function testOrderCancelModulePhrasesExistInEnglishAndSpanishDictionaries(): void
    {
        $moduleSrc = dirname(__DIR__, 4);
        $controllerSource = (string)file_get_contents($moduleSrc . '/Controller/Order/Cancel.php');
        $en = $this->loadDictionary($moduleSrc . '/i18n/en_US.csv');
        $es = $this->loadDictionary($moduleSrc . '/i18n/es_ES.csv');

        foreach (self::MODULE_OWNED_PHRASES as $phrase) {
            $this->assertStringContainsString($phrase, $controllerSource);
            $this->assertSame($phrase, $en[$phrase] ?? null);
            $this->assertArrayHasKey($phrase, $es);
            $this->assertNotSame('', trim($es[$phrase]));
            $this->assertNotSame($phrase, $es[$phrase]);
        }
    }

    private function loadDictionary(string $path): array
    {
        $entries = [];
        $handle = fopen($path, 'rb');
        $this->assertNotFalse($handle);

        while (($row = fgetcsv($handle, 0, ',', '"', '')) !== false) {
            if (isset($row[0], $row[1]) && is_string($row[0]) && is_string($row[1])) {
                $entries[$row[0]] = $row[1];
            }
        }
        fclose($handle);

        return $entries;
    }
}
