<?php
/**
 * This file is part of the MageObsidian - Catalog project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Catalog\Test\Unit\Service\Product;

use Magento\Framework\App\Config\ScopeConfigInterface;
use MageObsidian\Catalog\Service\Product\VideoEmbed;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class VideoEmbedTest extends TestCase
{
    private function embed(array $flags = []): VideoEmbed
    {
        $config = $this->createStub(ScopeConfigInterface::class);
        $config->method('isSetFlag')->willReturnCallback(
            static fn (string $path): bool => $flags[$path] ?? false
        );

        return new VideoEmbed($config);
    }

    public static function youtubeAddresses(): array
    {
        return [
            'watch page' => ['https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
            'watch page with more parameters' => ['https://www.youtube.com/watch?feature=share&v=dQw4w9WgXcQ&t=10'],
            'mobile site' => ['https://m.youtube.com/watch?v=dQw4w9WgXcQ'],
            'short link' => ['https://youtu.be/dQw4w9WgXcQ'],
            'embed address' => ['https://www.youtube.com/embed/dQw4w9WgXcQ'],
            'privacy embed address' => ['https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
            'shorts' => ['https://www.youtube.com/shorts/dQw4w9WgXcQ'],
            'plain http' => ['http://www.youtube.com/watch?v=dQw4w9WgXcQ'],
        ];
    }

    #[DataProvider('youtubeAddresses')]
    public function testEveryYoutubeAddressBecomesThePrivacyPlayer(string $address): void
    {
        $this->assertSame([
            'provider' => 'youtube',
            'embed' => 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0',
            'watch' => 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        ], $this->embed()->resolve($address));
    }

    public static function vimeoAddresses(): array
    {
        return [
            'page' => ['https://vimeo.com/76979871'],
            'www page' => ['https://www.vimeo.com/76979871'],
            'player address' => ['https://player.vimeo.com/video/76979871'],
        ];
    }

    #[DataProvider('vimeoAddresses')]
    public function testEveryVimeoAddressBecomesThePlayer(string $address): void
    {
        $this->assertSame([
            'provider' => 'vimeo',
            'embed' => 'https://player.vimeo.com/video/76979871?autoplay=1',
            'watch' => 'https://vimeo.com/76979871',
        ], $this->embed()->resolve($address));
    }

    public function testAnUnlistedVimeoVideoKeepsItsHash(): void
    {
        $this->assertSame(
            'https://player.vimeo.com/video/76979871?autoplay=1&h=abc123def4',
            $this->embed()->resolve('https://vimeo.com/76979871/abc123def4')['embed']
        );
    }

    public static function refused(): array
    {
        return [
            'another provider' => ['https://www.dailymotion.com/video/x7tgad0'],
            'a look-alike host' => ['https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ'],
            'a host that only ends alike' => ['https://notyoutube.com/watch?v=dQw4w9WgXcQ'],
            'no video id' => ['https://www.youtube.com/watch'],
            'an id that is not an id' => ['https://www.youtube.com/watch?v=<script>alert(1)</script>'],
            'a vimeo page without a number' => ['https://vimeo.com/channels/staffpicks'],
            'a script address' => ['javascript:alert(1)'],
            'an empty address' => [''],
            'a relative address' => ['/watch?v=dQw4w9WgXcQ'],
        ];
    }

    #[DataProvider('refused')]
    public function testAnythingElseIsRefused(string $address): void
    {
        $this->assertNull($this->embed()->resolve($address));
    }

    public function testAVimeoHashInTheQueryIsCarriedToThePlayer(): void
    {
        $this->assertSame([
            'provider' => 'vimeo',
            'embed' => 'https://player.vimeo.com/video/76979871?autoplay=1&h=abc123def4',
            'watch' => 'https://vimeo.com/76979871/abc123def4',
        ], $this->embed()->resolve('https://player.vimeo.com/video/76979871?h=abc123def4'));
    }

    public function testAQueryHashThatIsNotHexadecimalIsDropped(): void
    {
        $this->assertSame(
            'https://player.vimeo.com/video/76979871?autoplay=1',
            $this->embed()->resolve('https://vimeo.com/76979871?h=<script>')['embed']
        );
    }

    public function testThePathHashWinsOverTheQueryHash(): void
    {
        $this->assertSame(
            'https://player.vimeo.com/video/76979871?autoplay=1&h=aaaa',
            $this->embed()->resolve('https://vimeo.com/76979871/aaaa?h=bbbb')['embed']
        );
    }

    public function testShowRelatedTurnsOnYoutubeRelatedVideos(): void
    {
        $embed = $this->embed([VideoEmbed::SHOW_RELATED_PATH => true])
            ->resolve('https://youtu.be/dQw4w9WgXcQ')['embed'];

        $this->assertSame('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=1', $embed);
    }

    public function testAutoRestartLoopsYoutubeThroughItsOwnPlaylist(): void
    {
        $embed = $this->embed([VideoEmbed::AUTO_RESTART_PATH => true])
            ->resolve('https://youtu.be/dQw4w9WgXcQ')['embed'];

        $this->assertSame(
            'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&loop=1&playlist=dQw4w9WgXcQ',
            $embed
        );
    }

    public function testAutoRestartLoopsVimeoAfterTheHash(): void
    {
        $embed = $this->embed([VideoEmbed::AUTO_RESTART_PATH => true])
            ->resolve('https://vimeo.com/76979871/abc123def4')['embed'];

        $this->assertSame('https://player.vimeo.com/video/76979871?autoplay=1&h=abc123def4&loop=1', $embed);
    }

    public function testShowRelatedDoesNotChangeVimeo(): void
    {
        $embed = $this->embed([VideoEmbed::SHOW_RELATED_PATH => true])
            ->resolve('https://vimeo.com/76979871')['embed'];

        $this->assertSame('https://player.vimeo.com/video/76979871?autoplay=1', $embed);
    }

    public function testTheBasePlaybackSettingIsNeverConsultedSoNoThirdPartyLoadsWithThePage(): void
    {
        $paths = [];
        $config = $this->createStub(ScopeConfigInterface::class);
        $config->method('isSetFlag')->willReturnCallback(
            static function (string $path) use (&$paths): bool {
                $paths[] = $path;

                return $path === 'catalog/product_video/play_if_base';
            }
        );

        $embed = (new VideoEmbed($config))->resolve('https://youtu.be/dQw4w9WgXcQ')['embed'];

        $this->assertNotContains('catalog/product_video/play_if_base', $paths);
        $this->assertSame('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0', $embed);
    }
}
