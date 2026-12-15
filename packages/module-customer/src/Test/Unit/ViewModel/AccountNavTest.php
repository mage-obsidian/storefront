<?php
/**
 * This file is part of the MageObsidian - Customer project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Customer\Test\Unit\ViewModel;

use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\App\Request\Http;
use Magento\Framework\UrlInterface;
use Magento\Framework\Phrase;
use Magento\Framework\Phrase\Renderer\Placeholder;
use Magento\Framework\Phrase\RendererInterface;
use MageObsidian\Customer\Api\AccountLinkConditionInterface;
use MageObsidian\Customer\Api\AccountNavCounterInterface;
use MageObsidian\Customer\ViewModel\AccountNav;
use MageObsidian\Storefront\Api\FeatureAvailabilityInterface;
use PHPUnit\Framework\TestCase;
use RuntimeException;

/**
 * The account sidebar links come from di.xml; we assert injected links are sorted,
 * carry their label/url, and that the one matching the current full action name is
 * flagged active.
 */
class AccountNavTest extends TestCase
{
    private const LINKS = [
        'dashboard' => ['route' => 'customer/account', 'match' => 'customer_account_index', 'label' => 'Dashboard', 'sortOrder' => 10],
        'orders' => ['route' => 'sales/order/history', 'match' => 'sales_order', 'label' => 'My Orders', 'sortOrder' => 20],
        'edit' => ['route' => 'customer/account/edit', 'match' => 'customer_account_edit', 'label' => 'Account Information', 'sortOrder' => 40],
    ];

    protected function setUp(): void
    {
        if (!class_exists(Http::class)) {
            $this->markTestSkipped('Magento framework is not available in this runtime.');
        }
    }

    private function buildViewModel(
        string $fullActionName,
        ?array $links = null,
        array $flags = [],
        ?FeatureAvailabilityInterface $features = null
    ): AccountNav {
        $url = $this->createMock(UrlInterface::class);
        $url->method('getUrl')->willReturnCallback(static fn (string $route): string => '/' . $route);

        $request = $this->createMock(Http::class);
        $request->method('getFullActionName')->willReturn($fullActionName);

        $config = $this->createMock(ScopeConfigInterface::class);
        $config->method('isSetFlag')->willReturnCallback(static fn (string $path): bool => $flags[$path] ?? true);

        return new AccountNav($url, $request, $config, $links ?? self::LINKS, $features);
    }

    public function testReturnsInjectedLinksWithUrlAndLabel(): void
    {
        $links = $this->buildViewModel('customer_account_index')->getLinks();
        $ids = array_column($links, 'id');

        $this->assertSame(['dashboard', 'orders', 'edit'], $ids);
        $this->assertSame('/customer/account', $links[0]['url']);
        $this->assertSame('Dashboard', $links[0]['label']);
    }

    public function testSortsLinksBySortOrder(): void
    {
        $links = $this->buildViewModel('cms_index_index', [
            'edit' => ['route' => 'customer/account/edit', 'match' => 'customer_account_edit', 'label' => 'Edit', 'sortOrder' => 40],
            'dashboard' => ['route' => 'customer/account', 'match' => 'customer_account_index', 'label' => 'Dashboard', 'sortOrder' => 10],
        ])->getLinks();

        $this->assertSame(['dashboard', 'edit'], array_column($links, 'id'));
    }

    public function testSkipsLinksWithoutARoute(): void
    {
        $links = $this->buildViewModel('cms_index_index', [
            'broken' => ['match' => 'x', 'label' => 'Broken'],
            'dashboard' => ['route' => 'customer/account', 'match' => 'customer_account_index', 'label' => 'Dashboard'],
        ])->getLinks();

        $this->assertSame(['dashboard'], array_column($links, 'id'));
    }

    public function testFlagsTheActiveLinkByFullActionName(): void
    {
        $links = $this->buildViewModel('customer_account_edit')->getLinks();
        $active = array_values(array_filter($links, static fn (array $l): bool => $l['active']));

        $this->assertCount(1, $active);
        $this->assertSame('edit', $active[0]['id']);
    }

    public function testOrdersMatchByPrefix(): void
    {
        $links = $this->buildViewModel('sales_order_view')->getLinks();
        $active = array_values(array_filter($links, static fn (array $l): bool => $l['active']));

        $this->assertSame('orders', $active[0]['id']);
    }

    public function testNoActiveLinkOnUnrelatedPage(): void
    {
        $links = $this->buildViewModel('cms_index_index')->getLinks();
        $this->assertSame([], array_filter($links, static fn (array $l): bool => $l['active']));
    }

    public function testCarriesTheInjectedIcon(): void
    {
        $links = $this->buildViewModel('cms_index_index', [
            'wishlist' => ['route' => 'wishlist', 'label' => 'Wish List', 'icon' => 'heart'],
        ])->getLinks();

        $this->assertSame('heart', $links[0]['icon']);
    }

    public function testDefaultsIconAndCountWhenNotContributed(): void
    {
        $links = $this->buildViewModel('cms_index_index')->getLinks();

        $this->assertSame('', $links[0]['icon']);
        $this->assertNull($links[0]['count']);
    }

    public function testResolvesTheCountFromTheInjectedCounter(): void
    {
        $counter = $this->createMock(AccountNavCounterInterface::class);
        $counter->method('getCount')->willReturn(4);

        $links = $this->buildViewModel('cms_index_index', [
            'wishlist' => ['route' => 'wishlist', 'label' => 'Wish List', 'counter' => $counter],
        ])->getLinks();

        $this->assertSame(4, $links[0]['count']);
    }

    public function testANullCountIsKeptNull(): void
    {
        $counter = $this->createMock(AccountNavCounterInterface::class);
        $counter->method('getCount')->willReturn(null);

        $links = $this->buildViewModel('cms_index_index', [
            'orders' => ['route' => 'sales/order/history', 'label' => 'Orders', 'counter' => $counter],
        ])->getLinks();

        $this->assertNull($links[0]['count']);
    }

    public function testIgnoresACounterThatDoesNotImplementTheContract(): void
    {
        $links = $this->buildViewModel('cms_index_index', [
            'orders' => ['route' => 'sales/order/history', 'label' => 'Orders', 'counter' => new \stdClass()],
        ])->getLinks();

        $this->assertNull($links[0]['count']);
    }

    public function testDropsALinkWhoseFeatureIsSwitchedOff(): void
    {
        $links = $this->buildViewModel('cms_index_index', [
            'orders' => ['route' => 'sales/order/history', 'label' => 'Orders'],
            'newsletter' => ['route' => 'newsletter/manage', 'label' => 'Newsletter', 'config' => 'newsletter/general/active'],
        ], ['newsletter/general/active' => false])->getLinks();

        $this->assertSame(['orders'], array_column($links, 'id'));
    }

    public function testKeepsALinkWhoseFeatureIsSwitchedOn(): void
    {
        $links = $this->buildViewModel('cms_index_index', [
            'newsletter' => ['route' => 'newsletter/manage', 'label' => 'Newsletter', 'config' => 'newsletter/general/active'],
        ], ['newsletter/general/active' => true])->getLinks();

        $this->assertSame(['newsletter'], array_column($links, 'id'));
    }

    public function testAnUngatedLinkIsNeverAskedAboutConfiguration(): void
    {
        $links = $this->buildViewModel('cms_index_index', [
            'orders' => ['route' => 'sales/order/history', 'label' => 'Orders'],
        ], ['anything' => false])->getLinks();

        $this->assertSame(['orders'], array_column($links, 'id'));
    }

    private function features(array $available): FeatureAvailabilityInterface
    {
        $features = $this->createStub(FeatureAvailabilityInterface::class);
        $features->method('isAvailable')->willReturnCallback(
            static fn (string $name): bool => $available[$name] ?? false
        );

        return $features;
    }

    private function condition(bool $visible): AccountLinkConditionInterface
    {
        $condition = $this->createStub(AccountLinkConditionInterface::class);
        $condition->method('isVisible')->willReturn($visible);

        return $condition;
    }

    private function translating(array $dictionary, callable $run): void
    {
        $renderer = new class ($dictionary) implements RendererInterface {
            public function __construct(private readonly array $dictionary)
            {
            }

            public function render(array $source, array $arguments): string
            {
                return $this->dictionary[$source[0]] ?? $source[0];
            }
        };
        Phrase::setRenderer($renderer);
        try {
            $run();
        } finally {
            Phrase::setRenderer(new Placeholder());
        }
    }

    public function testTranslatesPlainStringLabelsThroughTheStoreLocale(): void
    {
        $this->translating(['My Orders' => 'Mis pedidos'], function (): void {
            $links = $this->buildViewModel('cms_index_index', [
                'orders' => ['route' => 'sales/order/history', 'label' => 'My Orders'],
            ])->getLinks();

            $this->assertSame('Mis pedidos', $links[0]['label']);
        });
    }

    public function testTranslatesALabelContributedAsAPhrase(): void
    {
        $this->translating(['Wish List' => 'Lista de deseos'], function (): void {
            $links = $this->buildViewModel('cms_index_index', [
                'wishlist' => ['route' => 'wishlist', 'label' => new Phrase('Wish List')],
            ])->getLinks();

            $this->assertSame('Lista de deseos', $links[0]['label']);
        });
    }

    public function testFallsBackToTheIdWhenALinkHasNoLabel(): void
    {
        $links = $this->buildViewModel('cms_index_index', [
            'orders' => ['route' => 'sales/order/history'],
        ])->getLinks();

        $this->assertSame('orders', $links[0]['label']);
    }

    public function testEveryIfconfigPathMustBeOn(): void
    {
        $links = [
            'a' => ['route' => 'a', 'label' => 'A', 'ifconfig' => ['x/on', 'y/on']],
            'b' => ['route' => 'b', 'label' => 'B', 'ifconfig' => ['x/on', 'y/off']],
        ];

        $result = $this->buildViewModel('cms_index_index', $links, ['x/on' => true, 'y/on' => true, 'y/off' => false]);

        $this->assertSame(['a'], array_column($result->getLinks(), 'id'));
    }

    public function testAnIfconfigPathThatIsNotAStringClosesTheLink(): void
    {
        $links = $this->buildViewModel('cms_index_index', [
            'a' => ['route' => 'a', 'label' => 'A', 'ifconfig' => [['nested']]],
            'b' => ['route' => 'b', 'label' => 'B', 'ifconfig' => ['']],
        ])->getLinks();

        $this->assertSame([], $links);
    }

    public function testAFeatureThatIsAvailableKeepsTheLink(): void
    {
        $links = $this->buildViewModel(
            'cms_index_index',
            ['wishlist' => ['route' => 'wishlist', 'label' => 'Wish List', 'feature' => 'wishlist']],
            [],
            $this->features(['wishlist' => true])
        )->getLinks();

        $this->assertSame(['wishlist'], array_column($links, 'id'));
    }

    public function testAnUnavailableFeatureDropsTheLink(): void
    {
        $links = $this->buildViewModel(
            'cms_index_index',
            [
                'wishlist' => ['route' => 'wishlist', 'label' => 'Wish List', 'feature' => 'wishlist'],
                'orders' => ['route' => 'sales/order/history', 'label' => 'Orders'],
            ],
            [],
            $this->features(['wishlist' => false])
        )->getLinks();

        $this->assertSame(['orders'], array_column($links, 'id'));
    }

    public function testEveryFeatureOfAListMustBeAvailable(): void
    {
        $links = $this->buildViewModel(
            'cms_index_index',
            ['x' => ['route' => 'x', 'label' => 'X', 'feature' => ['wishlist', 'reviews']]],
            [],
            $this->features(['wishlist' => true, 'reviews' => false])
        )->getLinks();

        $this->assertSame([], $links);
    }

    public function testAFeatureWithoutTheSeamClosesTheLink(): void
    {
        $links = $this->buildViewModel('cms_index_index', [
            'wishlist' => ['route' => 'wishlist', 'label' => 'Wish List', 'feature' => 'wishlist'],
        ])->getLinks();

        $this->assertSame([], $links);
    }

    public function testASeamThatThrowsClosesTheLinkInsteadOfTheWholeRail(): void
    {
        $features = $this->createStub(FeatureAvailabilityInterface::class);
        $features->method('isAvailable')->willThrowException(new RuntimeException('module removed'));

        $links = $this->buildViewModel(
            'cms_index_index',
            [
                'wishlist' => ['route' => 'wishlist', 'label' => 'Wish List', 'feature' => 'wishlist'],
                'orders' => ['route' => 'sales/order/history', 'label' => 'Orders'],
            ],
            [],
            $features
        )->getLinks();

        $this->assertSame(['orders'], array_column($links, 'id'));
    }

    public function testAVisibleConditionKeepsTheLink(): void
    {
        $links = $this->buildViewModel('cms_index_index', [
            'x' => ['route' => 'x', 'label' => 'X', 'condition' => $this->condition(true)],
        ])->getLinks();

        $this->assertSame(['x'], array_column($links, 'id'));
    }

    public function testAHiddenConditionDropsTheLink(): void
    {
        $links = $this->buildViewModel('cms_index_index', [
            'x' => ['route' => 'x', 'label' => 'X', 'condition' => $this->condition(false)],
        ])->getLinks();

        $this->assertSame([], $links);
    }

    public function testEveryConditionOfAListMustBeVisible(): void
    {
        $links = $this->buildViewModel('cms_index_index', [
            'x' => ['route' => 'x', 'label' => 'X', 'condition' => [$this->condition(true), $this->condition(false)]],
            'y' => ['route' => 'y', 'label' => 'Y', 'condition' => [$this->condition(true)]],
        ])->getLinks();

        $this->assertSame(['y'], array_column($links, 'id'));
    }

    public function testAConditionThatIsNotTheContractClosesTheLink(): void
    {
        $links = $this->buildViewModel('cms_index_index', [
            'x' => ['route' => 'x', 'label' => 'X', 'condition' => new \stdClass()],
            'y' => ['route' => 'y', 'label' => 'Y', 'condition' => null],
            'z' => ['route' => 'z', 'label' => 'Z', 'condition' => 'yes'],
        ])->getLinks();

        $this->assertSame([], $links);
    }

    public function testAConditionThatThrowsClosesOnlyItsLink(): void
    {
        $condition = $this->createStub(AccountLinkConditionInterface::class);
        $condition->method('isVisible')->willThrowException(new RuntimeException('boom'));

        $links = $this->buildViewModel('cms_index_index', [
            'x' => ['route' => 'x', 'label' => 'X', 'condition' => $condition],
            'y' => ['route' => 'y', 'label' => 'Y'],
        ])->getLinks();

        $this->assertSame(['y'], array_column($links, 'id'));
    }

    public function testFlagFeatureAndConditionAreAllRequired(): void
    {
        $link = static fn (AccountLinkConditionInterface $condition): array => [
            'route' => 'x',
            'label' => 'X',
            'ifconfig' => ['x/on'],
            'feature' => 'wishlist',
            'condition' => $condition,
        ];

        $open = $this->buildViewModel(
            'cms_index_index',
            ['x' => $link($this->condition(true))],
            ['x/on' => true],
            $this->features(['wishlist' => true])
        )->getLinks();
        $closed = $this->buildViewModel(
            'cms_index_index',
            ['x' => $link($this->condition(false))],
            ['x/on' => true],
            $this->features(['wishlist' => true])
        )->getLinks();

        $this->assertSame(['x'], array_column($open, 'id'));
        $this->assertSame([], $closed);
    }
}
