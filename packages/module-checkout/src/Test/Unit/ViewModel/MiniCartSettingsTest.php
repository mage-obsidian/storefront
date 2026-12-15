<?php
/**
 * This file is part of the MageObsidian - Checkout project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Checkout\Test\Unit\ViewModel;

use Magento\Framework\App\Config\ScopeConfigInterface;
use MageObsidian\Checkout\Api\MiniCartFooterContributionInterface;
use MageObsidian\Checkout\ViewModel\MiniCartSettings;
use PHPUnit\Framework\TestCase;
use RuntimeException;

class MiniCartSettingsTest extends TestCase
{
    protected function setUp(): void
    {
        if (!interface_exists(ScopeConfigInterface::class)) {
            $this->markTestSkipped('Magento Framework is not available in this runtime.');
        }
    }

    public function testIsEnabledFollowsTheSidebarDisplayFlag(): void
    {
        $this->assertTrue($this->settings(['checkout/sidebar/display' => true])->isEnabled());
        $this->assertFalse($this->settings(['checkout/sidebar/display' => false])->isEnabled());
    }

    public function testReadsTheMaximumNumberOfLines(): void
    {
        $this->assertSame(3, $this->settings(['checkout/sidebar/max_items_display_count' => '3'])->getMaxItems());
    }

    public function testNeverReportsLessThanOneLine(): void
    {
        $this->assertSame(1, $this->settings(['checkout/sidebar/max_items_display_count' => '0'])->getMaxItems());
        $this->assertSame(1, $this->settings(['checkout/sidebar/max_items_display_count' => null])->getMaxItems());
    }

    public function testOffersNoFooterItemsByDefault(): void
    {
        $this->assertSame([], $this->settings([])->getFooterItems());
    }

    public function testListsTheItemsContributedThroughDi(): void
    {
        $settings = $this->settings([], [
            'shipping' => ['label' => 'Free shipping over $50', 'sortOrder' => 20],
            'returns' => ['label' => 'Free returns', 'url' => '/returns', 'sortOrder' => 10],
        ]);

        $this->assertSame(
            [
                ['id' => 'returns', 'label' => 'Free returns', 'url' => '/returns'],
                ['id' => 'shipping', 'label' => 'Free shipping over $50', 'url' => ''],
            ],
            $settings->getFooterItems()
        );
    }

    public function testExpandsAContributionObjectIntoItsItems(): void
    {
        $contribution = new class implements MiniCartFooterContributionInterface {
            public function getFooterItems(): array
            {
                return [
                    ['id' => 'gift', 'label' => 'Gift wrap available'],
                    ['id' => 'care', 'label' => 'Care guide', 'url' => 'https://shop.test/care'],
                ];
            }
        };

        $this->assertSame(
            [
                ['id' => 'gift', 'label' => 'Gift wrap available', 'url' => ''],
                ['id' => 'care', 'label' => 'Care guide', 'url' => 'https://shop.test/care'],
            ],
            $this->settings([], ['extras' => $contribution])->getFooterItems()
        );
    }

    public function testAContributionThatThrowsLeavesTheOthersAlone(): void
    {
        $broken = new class implements MiniCartFooterContributionInterface {
            public function getFooterItems(): array
            {
                throw new RuntimeException('rule engine down');
            }
        };

        $settings = $this->settings([], ['broken' => $broken, 'ok' => ['label' => 'Still here']]);

        $this->assertSame([['id' => 'ok', 'label' => 'Still here', 'url' => '']], $settings->getFooterItems());
    }

    public function testDropsEntriesWithoutALabelOrOfTheWrongShape(): void
    {
        $settings = $this->settings([], [
            'blank' => ['label' => '   '],
            'missing' => ['url' => '/x'],
            'string' => 'nope',
            'number' => 7,
            'null' => null,
            'good' => ['label' => 'Kept'],
        ]);

        $this->assertSame(['good'], array_column($settings->getFooterItems(), 'id'));
    }

    public function testKeepsOnlyTheFirstItemOfARepeatedId(): void
    {
        $contribution = new class implements MiniCartFooterContributionInterface {
            public function getFooterItems(): array
            {
                return [['id' => 'promo', 'label' => 'Second']];
            }
        };

        $settings = $this->settings([], ['first' => ['id' => 'promo', 'label' => 'First'], 'later' => $contribution]);

        $this->assertSame([['id' => 'promo', 'label' => 'First', 'url' => '']], $settings->getFooterItems());
    }

    public function testNeverLetsAnUnsafeUrlReachTheLink(): void
    {
        $settings = $this->settings([], [
            'a' => ['label' => 'A', 'url' => 'javascript:alert(1)'],
            'b' => ['label' => 'B', 'url' => '//evil.test/x'],
            'c' => ['label' => 'C', 'url' => 'data:text/html,x'],
            'd' => ['label' => 'D', 'url' => 'HTTPS://shop.test/ok'],
            'e' => ['label' => 'E', 'url' => '/local'],
        ]);

        $this->assertSame(
            ['a' => '', 'b' => '', 'c' => '', 'd' => 'HTTPS://shop.test/ok', 'e' => '/local'],
            array_column($settings->getFooterItems(), 'url', 'id')
        );
    }

    private function settings(array $values, array $footer = []): MiniCartSettings
    {
        $config = $this->createMock(ScopeConfigInterface::class);
        $config->method('isSetFlag')->willReturnCallback(static fn (string $path): bool => (bool)($values[$path] ?? false));
        $config->method('getValue')->willReturnCallback(static fn (string $path) => $values[$path] ?? null);

        return new MiniCartSettings($config, $footer);
    }
}
