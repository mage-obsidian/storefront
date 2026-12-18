<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Plugin;

use Magento\Config\Model\Config as ConfigModel;
use Magento\Framework\Exception\LocalizedException;
use MageObsidian\CloudflareTurnstile\Model\Config;

class RejectTurnstileForAdminForms
{
    private const string ADMIN_SECTION = 'recaptcha_backend';

    private const string TYPE_FOR_GROUP = 'type_for';

    public function beforeSave(ConfigModel $subject): void
    {
        if ($subject->getData('section') !== self::ADMIN_SECTION) {
            return;
        }

        $forms = $this->formsSelectedWithTurnstile((array)$subject->getData('groups'));
        if ($forms === []) {
            return;
        }

        throw new LocalizedException(
            __(
                'Cloudflare Turnstile cannot protect the admin panel. Choose another captcha type for %1.',
                implode(', ', array_map(static fn (string $form): string => '"' . $form . '"', $forms))
            )
        );
    }

    private function formsSelectedWithTurnstile(array $groups): array
    {
        $fields = (array)($groups[self::TYPE_FOR_GROUP]['fields'] ?? []);
        $forms = [];
        foreach ($fields as $form => $field) {
            if (!empty($field['inherit'])) {
                continue;
            }
            if (($field['value'] ?? null) === Config::TYPE) {
                $forms[] = (string)$form;
            }
        }

        return $forms;
    }
}
