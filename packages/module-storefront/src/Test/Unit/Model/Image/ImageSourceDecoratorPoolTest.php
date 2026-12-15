<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Model\Image;

use MageObsidian\Storefront\Api\ImageSourceDecoratorInterface;
use MageObsidian\Storefront\Model\Image\ImageSource;
use MageObsidian\Storefront\Model\Image\ImageSourceDecoratorPool;
use PHPUnit\Framework\TestCase;

class ImageSourceDecoratorPoolTest extends TestCase
{
    private function decorator(callable $change): ImageSourceDecoratorInterface
    {
        $decorator = $this->createStub(ImageSourceDecoratorInterface::class);
        $decorator->method('decorate')->willReturnCallback($change);

        return $decorator;
    }

    public function testAnEmptyPoolReturnsTheSourceUntouched(): void
    {
        $source = new ImageSource('/a.jpg');

        $this->assertSame($source, (new ImageSourceDecoratorPool())->decorate($source));
    }

    public function testDecoratorsRunInDeclarationOrderEachSeeingThePreviousResult(): void
    {
        $pool = new ImageSourceDecoratorPool([
            'cdn' => $this->decorator(static fn (ImageSource $s): ImageSource => $s->withSrc('https://cdn.test' . $s->getSrc())),
            'lazy' => $this->decorator(static fn (ImageSource $s): ImageSource => $s->withAttributes(['loading' => 'lazy', 'src-seen' => $s->getSrc()])),
        ]);

        $result = $pool->decorate(new ImageSource('/a.jpg'));

        $this->assertSame('https://cdn.test/a.jpg', $result->getSrc());
        $this->assertSame(['loading' => 'lazy', 'src-seen' => 'https://cdn.test/a.jpg'], $result->getAttributes());
    }

    public function testWidthDescriptorsSurviveADecoratorThatOnlyRewritesUrls(): void
    {
        $pool = new ImageSourceDecoratorPool([
            'cdn' => $this->decorator(static fn (ImageSource $s): ImageSource => $s->withCandidates(array_map(
                static fn (array $c): array => ['url' => 'https://cdn.test' . $c['url']] + $c,
                $s->getCandidates()
            ))),
        ]);

        $result = $pool->decorate(new ImageSource('/a.jpg', [['url' => '/a-400.jpg', 'width' => 400]], '50vw'));

        $this->assertSame('https://cdn.test/a-400.jpg 400w', $result->getSrcset());
        $this->assertSame('50vw', $result->getSizes());
    }

    public function testADecoratorThatInjectsDensityDescriptorsAlongsideSizesIsNeutralised(): void
    {
        $pool = new ImageSourceDecoratorPool([
            'density' => $this->decorator(static fn (ImageSource $s): ImageSource => $s->withCandidates([
                ['url' => '/a-1x.jpg', 'density' => 1],
                ['url' => '/a-2x.jpg', 'density' => 2],
                ['url' => '/a-400.jpg', 'width' => 400],
            ])->withAttributes(['srcset' => '/a-1x.jpg 1x, /a-2x.jpg 2x'])),
        ]);

        $result = $pool->decorate(new ImageSource('/a.jpg', [], '50vw'));

        $this->assertSame('/a-400.jpg 400w', $result->getSrcset());
        $this->assertStringNotContainsString('x,', $result->getSrcset() . ',');
        $this->assertArrayNotHasKey('srcset', $result->getAttributes());
    }

    public function testADecoratorThatThrowsIsSkippedAndTheChainContinues(): void
    {
        $pool = new ImageSourceDecoratorPool([
            'broken' => $this->decorator(static fn (): never => throw new \RuntimeException('boom')),
            'ok' => $this->decorator(static fn (ImageSource $s): ImageSource => $s->withSrc('/ok.jpg')),
        ]);

        $this->assertSame('/ok.jpg', $pool->decorate(new ImageSource('/a.jpg'))->getSrc());
    }

    public function testEntriesDisabledInDiAreIgnored(): void
    {
        $pool = new ImageSourceDecoratorPool(['off' => null, 'cdn' => $this->decorator(static fn (ImageSource $s): ImageSource => $s->withSrc('/b.jpg'))]);

        $this->assertSame('/b.jpg', $pool->decorate(new ImageSource('/a.jpg'))->getSrc());
    }
}
