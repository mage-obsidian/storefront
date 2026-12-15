<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Model\PageBuilder;

class HistoryBackLink
{
    public const string MARKER = 'data-history-back';

    private const string ATTRIBUTE = '(\s+)([^\s"\'<>\/=]+)(?:\s*=\s*("[^"]*"|\'[^\']*\'|[^\s"\'=<>`]+))?';

    private const string HANDLER = '~^\s*(?:window\.)?history\.(?:go\(-1\)|back\(\))\s*;?\s*(?:return\s+false\s*;?\s*)?$~';

    public function rewrite(string $html): string
    {
        if (stripos($html, 'onclick') === false) {
            return $html;
        }

        return preg_replace_callback(
            '~(<a)\b((?:' . self::ATTRIBUTE . ')*+)(\s*/?>)~i',
            fn (array $tag): string => $this->rewriteTag($tag),
            $html
        ) ?? $html;
    }

    private function rewriteTag(array $tag): string
    {
        preg_match_all('~' . self::ATTRIBUTE . '~', $tag[2], $attributes, PREG_SET_ORDER);
        $names = array_map(static fn (array $attribute): string => strtolower($attribute[2]), $attributes);
        $handler = array_search('onclick', $names, true);
        if ($handler === false || !isset($attributes[$handler][3]) || !$this->isNative($attributes[$handler][3])) {
            return $tag[0];
        }

        $attributes[$handler][0] = in_array(self::MARKER, $names, true) ? '' : $attributes[$handler][1] . self::MARKER;

        return $tag[1] . implode('', array_column($attributes, 0)) . $tag[count($tag) - 1];
    }

    private function isNative(string $quoted): bool
    {
        $value = ($quoted[0] === '"' || $quoted[0] === "'") ? substr($quoted, 1, -1) : $quoted;

        return preg_match(self::HANDLER, $value) === 1;
    }
}
