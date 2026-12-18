<?php
/**
 * This file is part of the MageObsidian - CloudflareTurnstile project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\CloudflareTurnstile\Plugin;

use Magento\Framework\Serialize\Serializer\Json;
use Magento\ReCaptchaUi\Model\CaptchaTypeResolverInterface;
use MageObsidian\CloudflareTurnstile\Model\Config;
use MageObsidian\CloudflareTurnstile\Model\Csp\TurnstilePolicy;
use MageObsidian\Storefront\ViewModel\ReCaptcha;

class AnnounceTurnstile
{
    public function __construct(
        private readonly CaptchaTypeResolverInterface $typeResolver,
        private readonly TurnstilePolicy $policy,
        private readonly Json $json
    ) {
    }

    public function afterConfigFor(ReCaptcha $subject, array $result, string $formKey): array
    {
        if ($result === [] || !$this->isTurnstile($formKey)) {
            return $result;
        }

        $this->policy->allow();

        return $result + ['provider' => Config::TYPE];
    }

    public function afterSettingsFor(ReCaptcha $subject, string $result, string $formKey): string
    {
        if ($result === '' || !$this->isTurnstile($formKey)) {
            return $result;
        }

        return $this->json->serialize($subject->configFor($formKey));
    }

    private function isTurnstile(string $formKey): bool
    {
        return $this->typeResolver->getCaptchaTypeFor($formKey) === Config::CAPTCHA_TYPE;
    }
}
